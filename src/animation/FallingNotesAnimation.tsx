import { useEffect, useRef } from 'react';
import { getAudioContext } from '../audio/audioEngine';
import type { CountValue, MetronomeScheduler, ScheduledBeat, SubdivisionValue } from '../audio/scheduler';
import './FallingNotesAnimation.css';

// ---------------------------------------------------------------------------
// Geometry. Same viewBox as PendulumAnimation.tsx (240x220) so the Animation
// Area doesn't visibly resize/jump when swiping between the two.
// ---------------------------------------------------------------------------
const VIEW_W = 240;
const VIEW_H = 220;
const CENTER_X = VIEW_W / 2;
const LINE_Y = 185;
// Notes are created a little above the top edge so they don't visibly pop
// in -- the SVG itself clips to the viewBox via CSS overflow:hidden, and
// nothing is ever drawn below LINE_Y (see the frame loop), so the area
// below the line always stays empty, like a piano-roll's hit line.
const TOP_Y = -10;
// Constant fall speed (viewBox units/sec) for every note, always -- only the
// *spacing* between notes changes with bpm (see the per-frame math below),
// matching a Guitar-Hero-style piano roll rather than a metronome swing.
const SPEED = 70;

const MAIN_W = 36;
const SUB_W = 16;
const DOWNBEAT_W = MAIN_W + (MAIN_W - SUB_W);
const MAIN_H = 12;
const DOWNBEAT_H = 16;
const SUB_H = 6;
// Never let a note get shorter than this, even at absurd bpm/subdivision --
// past this point there's nothing more height can usefully communicate.
const MIN_NOTE_H = 2;
// Minimum guaranteed whitespace (px) between two adjacent notes' edges,
// regardless of bpm/subdivision/swing -- see computeHeightCap below.
const MIN_GAP_PX = 3;

// How far above the line idle/resting notes sit -- never flush with the
// line, so a paused/idle beat never reads as "currently clicking".
const REST_GAP_PX = 6;
// How long a just-crossed note flashes in place at the line before it's
// removed (see the 'crossed' branch in the frame loop).
const HIT_FLASH_SEC = 0.18;
// Below this many beats of travel remaining, Stop settles immediately
// instead of easing (avoids a near-zero-distance animation).
const STOP_EASE_EPS = 0.02;
// The post-Stop wind-down always *coasts* at the live bpm's normal speed
// first (so it looks exactly like falling notes, not a rushed snap), and
// only eases to a stop over this fixed final stretch -- see stoppingAnchor.
const EASE_TAIL_SEC = 0.35;

// Big count-position numbers beside the track, left for the downbeat and
// right for everything else (see the frame loop's hit-detection branch).
const COUNT_NUM_LEFT_X = CENTER_X - DOWNBEAT_W / 2 - 24;
const COUNT_NUM_RIGHT_X = CENTER_X + DOWNBEAT_W / 2 + 24;
const COUNT_NUM_Y = 110;

const SVG_NS = 'http://www.w3.org/2000/svg';

interface FallingNotesAnimationProps {
  isPlaying: boolean;
  getScheduler: () => MetronomeScheduler;
  count: CountValue;
  subdivision: SubdivisionValue;
  swing: boolean;
}

interface NoteRecord {
  groupEl: SVGGElement;
  rectEl: SVGRectElement;
  k: number;
  j: number;
  isMain: boolean;
  isDownbeat: boolean;
  countPosition: number | null;
  // Once true, this note is pinned at the line and mid hit-flash --
  // crossTimeSec is real audio-clock time, so its flash lifetime keeps
  // ticking correctly even across a Stop/ease/idle transition.
  crossed: boolean;
  crossTimeSec: number;
}

// Three rendering phases, mirroring PendulumAnimation.tsx's stop-mode
// machine:
// - 'active': a real scheduler session is playing. Positions come straight
//   from the last *fired* beat (getRecentBeats()) plus live bpm -- per
//   CLAUDE.md, never from the scheduler's next not-yet-fired slice -- so
//   this can't affect click timing. New crossings are detected and flashed.
// - 'stopping': Stop was just pressed. Notes keep coasting at the live bpm
//   from wherever they were toward the target beat (the next main beat, or
//   the next *downbeat* when Count is on -- see stoppingAnchor), then ease
//   to rest just above the line for a fixed final stretch. No new
//   crossings/flashes are triggered here -- audio has already stopped, so
//   nothing is really "hit" during this wind-down.
// - 'idle': never played yet, or the stopping ease has settled. A frozen
//   canonical layout at the live bpm's spacing, all notes greyed out.
type Phase = 'active' | 'stopping' | 'idle';

// Reads the audio clock directly every frame rather than reacting to React
// state or the scheduler's own lookahead queue. Notes are plain SVG
// elements created/positioned imperatively via refs, bypassing render
// entirely, the same pattern PendulumAnimation.tsx uses for its rod.
export function FallingNotesAnimation({ isPlaying, getScheduler, count, subdivision, swing }: FallingNotesAnimationProps) {
  const groupRef = useRef<SVGGElement | null>(null);
  const numLeftRef = useRef<SVGTextElement | null>(null);
  const numRightRef = useRef<SVGTextElement | null>(null);
  const notesMapRef = useRef<Map<string, NoteRecord>>(new Map());

  const isPlayingRef = useRef(isPlaying);
  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  const countRef = useRef(count);
  useEffect(() => {
    countRef.current = count;
  }, [count]);

  const subdivisionRef = useRef(subdivision);
  useEffect(() => {
    subdivisionRef.current = subdivision;
  }, [subdivision]);

  const swingRef = useRef(swing);
  useEffect(() => {
    swingRef.current = swing;
  }, [swing]);

  useEffect(() => {
    let rafId: number;

    let phase: Phase = 'idle';
    let settledBeat = 0; // idle rest position, in continuous beat units
    let stopFromBeat = 0;
    let stopToBeat = 0;
    let stopStartTime = 0;

    function clearNotes() {
      for (const rec of notesMapRef.current.values()) rec.groupEl.remove();
      notesMapRef.current.clear();
    }

    function hideCountNums() {
      const left = numLeftRef.current;
      const right = numRightRef.current;
      if (left) {
        left.textContent = '';
        left.classList.remove('falling-notes__count-num--on');
      }
      if (right) {
        right.textContent = '';
        right.classList.remove('falling-notes__count-num--on');
      }
    }

    function showCountNum(countPosition: number) {
      const isLeft = countPosition === 1;
      const left = numLeftRef.current;
      const right = numRightRef.current;
      if (left) {
        left.textContent = isLeft ? String(countPosition) : '';
        left.classList.toggle('falling-notes__count-num--on', isLeft);
      }
      if (right) {
        right.textContent = !isLeft ? String(countPosition) : '';
        right.classList.toggle('falling-notes__count-num--on', !isLeft);
      }
    }

    function frame() {
      const scheduler = getScheduler();
      const now = getAudioContext().currentTime;
      const prev = mostRecentBeat(getScheduler, now);
      const playing = isPlayingRef.current;
      const bpmLive = scheduler.getBpm();
      const secondsPerBeat = 60 / bpmLive;
      const subCount = subdivisionRef.current ?? 1;
      const swingOn = swingRef.current;
      const countLive = countRef.current;

      const prevPhase = phase;

      if (playing && prev) {
        phase = 'active';
      } else if (!playing) {
        if (phase === 'active') {
          // Stop was just pressed -- capture where the piano roll actually
          // was (using the real audio clock, not an accumulated rAF delta,
          // so this can't drift) and aim for the next qualifying beat: the
          // very next main beat normally, or the next *downbeat* if Count
          // is on, which may be several beats further out.
          const fromBeat = prev ? prev.beatNumber + (now - prev.time) / secondsPerBeat : 0;
          const nextBeat = Math.ceil(fromBeat - STOP_EASE_EPS);
          const toBeat = countLive !== null ? Math.ceil(nextBeat / countLive) * countLive : nextBeat;
          if (toBeat - fromBeat < STOP_EASE_EPS) {
            settledBeat = toBeat;
            phase = 'idle';
          } else {
            stopFromBeat = fromBeat;
            stopToBeat = toBeat;
            stopStartTime = now;
            phase = 'stopping';
          }
        } else if (phase === 'stopping') {
          const anchor = stoppingAnchor(now, stopStartTime, stopFromBeat, stopToBeat, secondsPerBeat);
          if (anchor.done) {
            settledBeat = stopToBeat;
            phase = 'idle';
          }
        }
      }
      // playing && !prev: the scheduler's first slice hasn't actually fired
      // yet (a brief ~50ms window right after Play) -- leave phase as-is
      // and keep rendering whatever it already showed for those few frames.

      const crossingEnabled = phase === 'active' && prev !== null;

      // A fresh scheduler session (Play, whether from idle or from
      // mid-ease) resets the scheduler's own beat numbering to 0, so old
      // note ids would collide with new ones at different real positions --
      // start clean.
      if (phase === 'active' && prevPhase !== 'active') {
        clearNotes();
      }
      // The big side numbers only ever reflect an actual beat that just
      // fired -- while not actively playing, nothing new can fire, so they
      // go away rather than showing a stale beat.
      if (!crossingEnabled || countLive === null) {
        hideCountNums();
      }

      const group = groupRef.current;
      if (!group) {
        rafId = requestAnimationFrame(frame);
        return;
      }

      let anchorTimeSec: number;
      let anchorBeat: number;
      let nowRefSec: number;
      let restOffsetPx: number;
      if (crossingEnabled && prev) {
        anchorTimeSec = prev.time;
        anchorBeat = prev.beatNumber;
        nowRefSec = now;
        restOffsetPx = 0;
      } else if (phase === 'stopping') {
        const anchor = stoppingAnchor(now, stopStartTime, stopFromBeat, stopToBeat, secondsPerBeat);
        anchorTimeSec = 0;
        anchorBeat = anchor.anchorBeat;
        nowRefSec = 0;
        restOffsetPx = REST_GAP_PX * anchor.restEase;
      } else {
        anchorTimeSec = 0;
        anchorBeat = settledBeat;
        nowRefSec = 0;
        restOffsetPx = REST_GAP_PX;
      }

      const perBeatPx = SPEED * secondsPerBeat;
      const heightCap = computeHeightCap(perBeatPx, subCount, swingOn);
      const kFwd = Math.ceil((LINE_Y - TOP_Y) / perBeatPx) + 1;
      // No back-window needed: a note that's already crossed is exempt from
      // this range check entirely (see the 'crossed' branch below), and a
      // not-yet-crossed note behind the anchor would already have crossed
      // in an earlier frame -- real time only moves forward.
      const kMax = Math.ceil(anchorBeat + kFwd);
      const kMin = Math.max(0, Math.floor(anchorBeat));

      for (let k = kMin; k <= kMax; k++) {
        for (let j = 0; j < subCount; j++) {
          const id = `${k}_${j}`;
          if (!notesMapRef.current.has(id)) {
            notesMapRef.current.set(id, makeNoteRecord(group, k, j));
          }
        }
      }

      for (const [id, rec] of notesMapRef.current) {
        if (rec.crossed) {
          if (now - rec.crossTimeSec >= HIT_FLASH_SEC) {
            rec.groupEl.remove();
            notesMapRef.current.delete(id);
          }
          continue;
        }

        if (rec.j >= subCount || rec.k < kMin || rec.k > kMax) {
          rec.groupEl.remove();
          notesMapRef.current.delete(id);
          continue;
        }

        rec.countPosition = countLive !== null ? (rec.k % countLive) + 1 : null;
        rec.isDownbeat = rec.isMain && rec.countPosition === 1;

        const offsetBeats = rec.k - anchorBeat + fracFor(rec.j, subCount, swingOn);
        const predictedTimeSec = anchorTimeSec + offsetBeats * secondsPerBeat;

        if (crossingEnabled && predictedTimeSec <= nowRefSec) {
          rec.crossed = true;
          rec.crossTimeSec = now;
          const { w, h } = noteDims(rec.isMain, rec.isDownbeat, heightCap);
          rec.rectEl.setAttribute('width', String(w));
          rec.rectEl.setAttribute('height', String(h));
          rec.rectEl.setAttribute('x', String(CENTER_X - w / 2));
          rec.rectEl.setAttribute('y', String(LINE_Y - h));
          rec.rectEl.setAttribute('class', `${noteFillClass(rec.isMain, true)} falling-notes__note--hit`);
          if (rec.isMain && rec.countPosition !== null) {
            showCountNum(rec.countPosition);
          }
          continue;
        }

        if (!crossingEnabled && predictedTimeSec < nowRefSec) {
          // Would already be past the line -- with playback stopped/settled
          // there's no real click to sync a flash to, so it just goes away.
          rec.groupEl.remove();
          notesMapRef.current.delete(id);
          continue;
        }

        const y = LINE_Y - restOffsetPx - SPEED * (predictedTimeSec - nowRefSec);
        const { w, h } = noteDims(rec.isMain, rec.isDownbeat, heightCap);
        rec.rectEl.setAttribute('width', String(w));
        rec.rectEl.setAttribute('height', String(h));
        rec.rectEl.setAttribute('x', String(CENTER_X - w / 2));
        rec.rectEl.setAttribute('y', String(y - h));
        rec.rectEl.setAttribute('class', noteFillClass(rec.isMain, crossingEnabled));
      }

      rafId = requestAnimationFrame(frame);
    }

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      clearNotes();
    };
  }, [getScheduler]);

  return (
    <div className="falling-notes">
      <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} className="falling-notes__svg" preserveAspectRatio="xMidYMid meet">
        <line x1={0} y1={LINE_Y} x2={VIEW_W} y2={LINE_Y} className="falling-notes__line" />
        <text ref={numLeftRef} x={COUNT_NUM_LEFT_X} y={COUNT_NUM_Y} textAnchor="middle" dominantBaseline="middle" className="falling-notes__count-num" />
        <text ref={numRightRef} x={COUNT_NUM_RIGHT_X} y={COUNT_NUM_Y} textAnchor="middle" dominantBaseline="middle" className="falling-notes__count-num" />
        <g ref={groupRef} />
      </svg>
    </div>
  );
}

// The beat most recently on-or-before "now" -- i.e. whichever beat's click
// most recently fired. Mirrors PendulumAnimation.tsx's helper of the same
// name/shape; kept as its own copy so each animation module stays
// self-contained.
function mostRecentBeat(getScheduler: () => MetronomeScheduler, now: number): ScheduledBeat | null {
  let prev: ScheduledBeat | null = null;
  for (const beat of getScheduler().getRecentBeats()) {
    if (beat.time <= now && (prev === null || beat.time > prev.time)) prev = beat;
  }
  return prev;
}

// The post-Stop wind-down's virtual playhead. Coasts at the current bpm's
// normal speed (identical motion to active playback) for however much of
// the remaining distance isn't covered by the fixed EASE_TAIL_SEC-long
// deceleration, so a downbeat several beats away (Count on) still looks
// like falling notes, not a rushed snap -- only the final short stretch
// actually eases. restEase (0..1) drives how far the little rest-position
// offset above the line has faded in, so that offset appears gradually
// during the tail instead of popping in the instant Stop is pressed.
function stoppingAnchor(
  now: number,
  startTime: number,
  fromBeat: number,
  toBeat: number,
  secondsPerBeat: number,
): { anchorBeat: number; restEase: number; done: boolean } {
  const distanceBeats = toBeat - fromBeat;
  const tailBeatsAtTempo = EASE_TAIL_SEC / secondsPerBeat;
  const tailSpanBeats = Math.min(distanceBeats, tailBeatsAtTempo);
  const tailStartBeats = distanceBeats - tailSpanBeats;
  const elapsed = now - startTime;
  const coastElapsedNeeded = tailStartBeats * secondsPerBeat;

  if (elapsed < coastElapsedNeeded) {
    return { anchorBeat: fromBeat + elapsed / secondsPerBeat, restEase: 0, done: false };
  }
  const tailProgress = Math.min(1, (elapsed - coastElapsedNeeded) / EASE_TAIL_SEC);
  const eased = 1 - Math.pow(1 - tailProgress, 3); // ease-out cubic
  return {
    anchorBeat: fromBeat + tailStartBeats + tailSpanBeats * eased,
    restEase: eased,
    done: tailProgress >= 1,
  };
}

// Fraction of a beat (0..1) at which subdivision index j falls -- identical
// derivation to PendulumAnimation.tsx's computeBoundaryFractions, just
// per-index instead of listing all boundaries at once.
function fracFor(j: number, subCount: number, swingOn: boolean): number {
  if (!swingOn || (subCount !== 2 && subCount !== 4)) return j / subCount;
  const pairIndex = Math.floor(j / 2);
  const within = j % 2;
  const pairSpan = 2 / subCount;
  const pairStart = pairIndex * pairSpan;
  return within === 0 ? pairStart : pairStart + pairSpan * (2 / 3);
}

// The smallest gap (in beat-fractions) between any two consecutive slices --
// with swing on, the "short" side of each long-short pair is tighter than
// the plain 1/subCount spacing, so that's what has to drive the height cap.
function minFracGap(subCount: number, swingOn: boolean): number {
  if (subCount <= 1) return 1;
  if (swingOn && (subCount === 2 || subCount === 4)) return 2 / (3 * subCount);
  return 1 / subCount;
}

// Caps note height so that even the tightest-spaced pair of adjacent notes
// (whatever their types) keeps at least MIN_GAP_PX of whitespace between
// them, at the current bpm/subdivision/swing -- this is what keeps the
// piano roll from drawing overlapping notes at fast tempos or subdivisions.
function computeHeightCap(perBeatPx: number, subCount: number, swingOn: boolean): number {
  const minSpacingPx = perBeatPx * minFracGap(subCount, swingOn);
  return Math.max(MIN_NOTE_H, minSpacingPx - MIN_GAP_PX);
}

function noteDims(isMain: boolean, isDownbeat: boolean, heightCap: number): { w: number; h: number } {
  const w = isDownbeat ? DOWNBEAT_W : isMain ? MAIN_W : SUB_W;
  const baseH = isMain ? (isDownbeat ? DOWNBEAT_H : MAIN_H) : SUB_H;
  const h = Math.max(MIN_NOTE_H, Math.min(baseH, heightCap));
  return { w, h };
}

function noteFillClass(isMain: boolean, bright: boolean): string {
  if (isMain) return bright ? 'falling-notes__note falling-notes__note--main' : 'falling-notes__note falling-notes__note--main-idle';
  return bright ? 'falling-notes__note falling-notes__note--sub' : 'falling-notes__note falling-notes__note--sub-idle';
}

function makeNoteRecord(parent: SVGGElement, k: number, j: number): NoteRecord {
  const groupEl = document.createElementNS(SVG_NS, 'g');
  const rectEl = document.createElementNS(SVG_NS, 'rect');
  rectEl.setAttribute('rx', '3');
  groupEl.appendChild(rectEl);
  parent.appendChild(groupEl);
  return {
    groupEl,
    rectEl,
    k,
    j,
    isMain: j === 0,
    isDownbeat: false,
    countPosition: null,
    crossed: false,
    crossTimeSec: 0,
  };
}
