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
// nothing is ever drawn below LINE_Y (a note is removed the instant it
// reaches the line -- see the frame loop), so the area below the line
// always stays empty, like a piano-roll's hit line.
const TOP_Y = -10;
// Constant fall speed (viewBox units/sec) for every note, always -- only the
// *spacing* between notes changes with bpm (see the per-frame math below),
// matching a Guitar-Hero-style piano roll rather than a metronome swing.
const SPEED = 70;

const MAIN_W = 36;
const SUB_W = 16;
const DOWNBEAT_W = MAIN_W + (MAIN_W - SUB_W);
// One shared height for every note regardless of type -- a taller downbeat
// or main note reads as "this one lasts longer", which doesn't match how a
// metronome click actually works and made the spacing feel visually
// inconsistent with the real timing. Only width distinguishes note types now.
const NOTE_H = 10;
// Never let a note get shorter than this, even at absurd bpm/subdivision --
// past this point there's nothing more height can usefully communicate.
const MIN_NOTE_H = 2;
// Minimum guaranteed whitespace (px) between two adjacent notes' edges,
// regardless of bpm/subdivision/swing -- see computeHeightCap below.
const MIN_GAP_PX = 3;

// How long the click-line flash stays at peak before fading back out.
const LINE_FLASH_SEC = 0.15;
// Peak opacity of the line flash -- main beats flash brighter than
// subdivisions, both using the same accent hue (see FallingNotesAnimation.css).
const LINE_FLASH_PEAK_MAIN = 1;
const LINE_FLASH_PEAK_SUB = 0.5;

// How long the whole track fades out when Stop is pressed. Deliberately no
// motion here -- just an opacity fade to nothing. On the next Play, notes
// reappear instantly in the correct position to start on Count 1.
const FADE_OUT_SEC = 0.2;

// Big count-position numbers beside the track, centered between the screen
// edge and the note lane, and resting just above the click line -- 1 always
// on the left, everything else on the right (see the frame loop's
// hit-detection branch).
const LANE_LEFT_EDGE = CENTER_X - DOWNBEAT_W / 2;
const LANE_RIGHT_EDGE = CENTER_X + DOWNBEAT_W / 2;
const COUNT_NUM_LEFT_X = LANE_LEFT_EDGE / 2;
const COUNT_NUM_RIGHT_X = (LANE_RIGHT_EDGE + VIEW_W) / 2;
const COUNT_NUM_Y = LINE_Y - 14;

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
}

// Two rendering phases:
// - 'active': a real scheduler session is playing. Positions come straight
//   from the last *fired* beat (getRecentBeats()) plus live bpm -- per
//   CLAUDE.md, never from the scheduler's next not-yet-fired slice -- so
//   this can't affect click timing. A note is removed the instant it
//   reaches the line (no lingering flash on the note itself -- see the
//   click-line flash instead), and each main-beat hit also flashes the
//   line and updates the big side number.
// - 'idle': never played yet, or Stop was pressed. The whole track (notes +
//   side numbers) fades to nothing over FADE_OUT_SEC and stays empty --
//   no static "ready" layout, no coasting/easing motion. The next Play
//   rebuilds it instantly from a fresh scheduler session.
type Phase = 'active' | 'idle';

// Reads the audio clock directly every frame rather than reacting to React
// state or the scheduler's own lookahead queue. Notes are plain SVG
// elements created/positioned imperatively via refs, bypassing render
// entirely, the same pattern PendulumAnimation.tsx uses for its rod.
export function FallingNotesAnimation({ isPlaying, getScheduler, count, subdivision, swing }: FallingNotesAnimationProps) {
  const groupRef = useRef<SVGGElement | null>(null);
  const wrapperRef = useRef<SVGGElement | null>(null);
  const numLeftRef = useRef<SVGTextElement | null>(null);
  const numRightRef = useRef<SVGTextElement | null>(null);
  const lineFlashRef = useRef<SVGLineElement | null>(null);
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
    let fadeStartTime = 0;
    let lineFlashStartTime = -Infinity;
    let lineFlashPeak = 0;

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

    function triggerLineFlash(now: number, isMain: boolean) {
      lineFlashStartTime = now;
      lineFlashPeak = isMain ? LINE_FLASH_PEAK_MAIN : LINE_FLASH_PEAK_SUB;
      const line = lineFlashRef.current;
      if (line) line.setAttribute('class', isMain ? 'falling-notes__line-flash falling-notes__line-flash--main' : 'falling-notes__line-flash falling-notes__line-flash--sub');
    }

    function updateLineFlash(now: number) {
      const line = lineFlashRef.current;
      if (!line) return;
      const elapsed = now - lineFlashStartTime;
      const opacity = elapsed >= LINE_FLASH_SEC ? 0 : lineFlashPeak * (1 - elapsed / LINE_FLASH_SEC);
      line.setAttribute('opacity', String(Math.max(0, opacity)));
    }

    function frame() {
      const scheduler = getScheduler();
      const now = getAudioContext().currentTime;
      const prev = mostRecentBeat(getScheduler, now);
      const playing = isPlayingRef.current;

      const prevPhase = phase;
      if (playing && prev) {
        phase = 'active';
      } else if (!playing && phase === 'active') {
        phase = 'idle';
        fadeStartTime = now;
      }
      // playing && !prev: the scheduler's first slice hasn't actually fired
      // yet (a brief ~50ms window right after Play) -- leave phase as-is
      // and keep rendering whatever it already showed for those few frames.

      const wrapper = wrapperRef.current;
      const group = groupRef.current;
      if (!wrapper || !group) {
        rafId = requestAnimationFrame(frame);
        return;
      }

      if (phase === 'active' && prevPhase !== 'active') {
        // A fresh scheduler session (Play, whether from idle or mid-fade)
        // resets the scheduler's own beat numbering to 0, so old note ids
        // would collide with new ones at different real positions -- start
        // clean and pop back in instantly, no fade-in.
        clearNotes();
        wrapper.setAttribute('opacity', '1');
      }

      if (phase === 'idle') {
        // Whatever was on screen when Stop was pressed just stays frozen --
        // no more position updates -- while the fade-out handles the rest.
        hideCountNums();
        const elapsed = now - fadeStartTime;
        if (elapsed < FADE_OUT_SEC) {
          wrapper.setAttribute('opacity', String(Math.max(0, 1 - elapsed / FADE_OUT_SEC)));
        } else {
          wrapper.setAttribute('opacity', '0');
          if (notesMapRef.current.size > 0) clearNotes();
        }
        updateLineFlash(now);
        rafId = requestAnimationFrame(frame);
        return;
      }

      // phase === 'active' from here on, with a real fired beat to anchor to.
      const anchorTimeSec = prev!.time;
      const anchorBeat = prev!.beatNumber;

      const bpmLive = scheduler.getBpm();
      const secondsPerBeat = 60 / bpmLive;
      const subCount = subdivisionRef.current ?? 1;
      const swingOn = swingRef.current;
      const countLive = countRef.current;

      const perBeatPx = SPEED * secondsPerBeat;
      const heightCap = computeHeightCap(perBeatPx, subCount, swingOn);
      const kFwd = Math.ceil((LINE_Y - TOP_Y) / perBeatPx) + 1;
      // No back-window needed: a note is removed the instant it crosses (see
      // below), and one behind the anchor would already have crossed in an
      // earlier frame -- real time only moves forward.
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
        if (rec.j >= subCount || rec.k < kMin || rec.k > kMax) {
          rec.groupEl.remove();
          notesMapRef.current.delete(id);
          continue;
        }

        rec.countPosition = countLive !== null ? (rec.k % countLive) + 1 : null;
        rec.isDownbeat = rec.isMain && rec.countPosition === 1;

        const offsetBeats = rec.k - anchorBeat + fracFor(rec.j, subCount, swingOn);
        const predictedTimeSec = anchorTimeSec + offsetBeats * secondsPerBeat;

        if (predictedTimeSec <= now) {
          // Hit -- the click line flashes to mark it instead of the note
          // itself doing anything, and the note just disappears.
          triggerLineFlash(now, rec.isMain);
          if (rec.isMain && rec.countPosition !== null) {
            showCountNum(rec.countPosition);
          }
          rec.groupEl.remove();
          notesMapRef.current.delete(id);
          continue;
        }

        const y = LINE_Y - SPEED * (predictedTimeSec - now);
        const { w, h } = noteDims(rec.isMain, rec.isDownbeat, heightCap);
        rec.rectEl.setAttribute('width', String(w));
        rec.rectEl.setAttribute('height', String(h));
        rec.rectEl.setAttribute('x', String(CENTER_X - w / 2));
        rec.rectEl.setAttribute('y', String(y - h));
        rec.rectEl.setAttribute('class', noteFillClass(rec.isMain));
      }

      updateLineFlash(now);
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
        <line ref={lineFlashRef} x1={0} y1={LINE_Y} x2={VIEW_W} y2={LINE_Y} className="falling-notes__line-flash" opacity={0} />
        <g ref={wrapperRef}>
          <text ref={numLeftRef} x={COUNT_NUM_LEFT_X} y={COUNT_NUM_Y} textAnchor="middle" dominantBaseline="middle" className="falling-notes__count-num" />
          <text ref={numRightRef} x={COUNT_NUM_RIGHT_X} y={COUNT_NUM_Y} textAnchor="middle" dominantBaseline="middle" className="falling-notes__count-num" />
          <g ref={groupRef} />
        </g>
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
// keeps at least MIN_GAP_PX of whitespace between them, at the current
// bpm/subdivision/swing -- this is what keeps the piano roll from drawing
// overlapping notes at fast tempos or subdivisions.
function computeHeightCap(perBeatPx: number, subCount: number, swingOn: boolean): number {
  const minSpacingPx = perBeatPx * minFracGap(subCount, swingOn);
  return Math.max(MIN_NOTE_H, minSpacingPx - MIN_GAP_PX);
}

function noteDims(isMain: boolean, isDownbeat: boolean, heightCap: number): { w: number; h: number } {
  const w = isDownbeat ? DOWNBEAT_W : isMain ? MAIN_W : SUB_W;
  const h = Math.max(MIN_NOTE_H, Math.min(NOTE_H, heightCap));
  return { w, h };
}

function noteFillClass(isMain: boolean): string {
  return isMain ? 'falling-notes__note falling-notes__note--main' : 'falling-notes__note falling-notes__note--sub';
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
  };
}
