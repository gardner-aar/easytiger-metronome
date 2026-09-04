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

// The click-line flash's duration is capped well below the real gap between
// hits (see triggerLineFlash) so it always fully decays and pulses visibly,
// even at dense subdivisions/swing where hits can be well under 100ms
// apart -- otherwise each new hit retriggers before the last one fades,
// and the line reads as permanently lit rather than flashing.
const BASE_LINE_FLASH_SEC = 0.15;
const MIN_LINE_FLASH_SEC = 0.05;
// Fraction of the gap between hits the flash is allowed to occupy, leaving
// the rest as visible "off" time.
const LINE_FLASH_DUTY = 0.6;
// Peak opacity of the line flash -- main beats flash brighter than
// subdivisions, both using the same accent hue (see FallingNotesAnimation.css).
const LINE_FLASH_PEAK_MAIN = 1;
const LINE_FLASH_PEAK_SUB = 0.5;

// How long the crossfade from "frozen where playback stopped" to "dimmed
// ready layout" takes when Stop is pressed. Playback itself stops
// instantly (no coasting/easing) -- this is purely a visual opacity
// crossfade between two static snapshots, not motion.
const CROSSFADE_SEC = 0.25;
// Resting opacity of the idle/ready layout -- notes keep their normal
// colors, just dimmed, rather than switching to separate grey variants.
const IDLE_OPACITY = 0.5;
// How far above the line the idle/ready layout's nearest note sits, so it
// never reads as "currently clicking".
const REST_GAP_PX = 6;

// Big count-position numbers beside the track, centered between the screen
// edge and the note lane, resting just above the click line.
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

// Three rendering phases:
// - 'active': a real scheduler session is playing. Positions come straight
//   from the last *fired* beat (getRecentBeats()) plus live bpm -- per
//   CLAUDE.md, never from the scheduler's next not-yet-fired slice -- so
//   this can't affect click timing. A note is removed the instant it
//   reaches the line; the click line flashes and the big side number
//   updates instead of the note itself animating.
// - 'stopping': Stop was just pressed. Playback stops immediately -- the
//   live notes freeze in place (no more position updates) and cross-fade
//   out while the dimmed "ready for next Play" layout cross-fades in
//   underneath, over CROSSFADE_SEC. Purely an opacity blend of two static
//   snapshots, not motion.
// - 'idle': the crossfade has finished (or this is the very first load).
//   Only the dimmed ready layout shows, at IDLE_OPACITY, still reflowing
//   live with bpm/subdivision/swing changes.
type Phase = 'active' | 'stopping' | 'idle';

// Reads the audio clock directly every frame rather than reacting to React
// state or the scheduler's own lookahead queue. Notes are plain SVG
// elements created/positioned imperatively via refs, bypassing render
// entirely, the same pattern PendulumAnimation.tsx uses for its rod.
export function FallingNotesAnimation({ isPlaying, getScheduler, count, subdivision, swing }: FallingNotesAnimationProps) {
  const liveGroupRef = useRef<SVGGElement | null>(null);
  const idleGroupRef = useRef<SVGGElement | null>(null);
  const numLeftRef = useRef<SVGTextElement | null>(null);
  const numRightRef = useRef<SVGTextElement | null>(null);
  const lineFlashRef = useRef<SVGLineElement | null>(null);
  const liveNotesMapRef = useRef<Map<string, NoteRecord>>(new Map());
  const idleNotesMapRef = useRef<Map<string, NoteRecord>>(new Map());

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

    // Captured once -- these Map instances never get reassigned (only
    // mutated) for the lifetime of the component, so it's safe to close
    // over them directly, including in the cleanup below.
    const liveNotesMap = liveNotesMapRef.current;
    const idleNotesMap = idleNotesMapRef.current;

    let phase: Phase = 'idle';
    let stopStartTime = 0;
    let lineFlashStartTime = -Infinity;
    let lineFlashPeak = 0;
    let lineFlashDurSec = BASE_LINE_FLASH_SEC;

    function clearMap(map: Map<string, NoteRecord>) {
      for (const rec of map.values()) rec.groupEl.remove();
      map.clear();
    }

    function hideCountNums() {
      const left = numLeftRef.current;
      const right = numRightRef.current;
      if (left) {
        left.textContent = '';
        left.classList.remove('falling-notes__count-num--on', 'falling-notes__count-num--secondary');
      }
      if (right) {
        right.textContent = '';
        right.classList.remove('falling-notes__count-num--on', 'falling-notes__count-num--secondary');
      }
    }

    // 1 always starts on the left the moment Play is pressed (k=0, the
    // scheduler's own beat numbering always resets to 0 on start()) and
    // alternates strictly by absolute beat index from there -- not by
    // count position -- so for an odd Count, 1 lands on the right every
    // other cycle, which is expected.
    function showCountNum(countPosition: number, isLeft: boolean) {
      const isPrimary = countPosition === 1;
      const left = numLeftRef.current;
      const right = numRightRef.current;
      if (left) {
        left.textContent = isLeft ? String(countPosition) : '';
        left.classList.toggle('falling-notes__count-num--on', isLeft);
        left.classList.toggle('falling-notes__count-num--secondary', isLeft && !isPrimary);
      }
      if (right) {
        right.textContent = !isLeft ? String(countPosition) : '';
        right.classList.toggle('falling-notes__count-num--on', !isLeft);
        right.classList.toggle('falling-notes__count-num--secondary', !isLeft && !isPrimary);
      }
    }

    function triggerLineFlash(now: number, isMain: boolean, minGapSec: number) {
      lineFlashStartTime = now;
      lineFlashPeak = isMain ? LINE_FLASH_PEAK_MAIN : LINE_FLASH_PEAK_SUB;
      lineFlashDurSec = Math.max(MIN_LINE_FLASH_SEC, Math.min(BASE_LINE_FLASH_SEC, minGapSec * LINE_FLASH_DUTY));
      const line = lineFlashRef.current;
      if (line) {
        line.setAttribute('class', isMain ? 'falling-notes__line-flash falling-notes__line-flash--main' : 'falling-notes__line-flash falling-notes__line-flash--sub');
      }
    }

    function updateLineFlash(now: number) {
      const line = lineFlashRef.current;
      if (!line) return;
      const elapsed = now - lineFlashStartTime;
      const opacity = elapsed >= lineFlashDurSec ? 0 : lineFlashPeak * (1 - elapsed / lineFlashDurSec);
      line.setAttribute('opacity', String(Math.max(0, opacity)));
    }

    // The dimmed "ready for next Play" layout: a virtual session that
    // hasn't started yet (anchor beat 0 at virtual time 0), so every note
    // sits at its natural resting spacing for the live bpm, nothing ever
    // crosses the line, and it stays current if bpm/subdivision/swing
    // change while stopped.
    function updateIdleLayout(secondsPerBeat: number, subCount: number, swingOn: boolean, countLive: CountValue) {
      const group = idleGroupRef.current;
      if (!group) return;

      const perBeatPx = SPEED * secondsPerBeat;
      const heightCap = computeHeightCap(perBeatPx, subCount, swingOn);
      const kFwd = Math.ceil((LINE_Y - TOP_Y) / perBeatPx) + 1;
      const kMin = 0;
      const kMax = kFwd;

      for (let k = kMin; k <= kMax; k++) {
        for (let j = 0; j < subCount; j++) {
          const id = `${k}_${j}`;
          if (!idleNotesMap.has(id)) {
            idleNotesMap.set(id, makeNoteRecord(group, k, j));
          }
        }
      }

      for (const [id, rec] of idleNotesMap) {
        if (rec.j >= subCount || rec.k < kMin || rec.k > kMax) {
          rec.groupEl.remove();
          idleNotesMap.delete(id);
          continue;
        }

        rec.countPosition = countLive !== null ? (rec.k % countLive) + 1 : null;
        rec.isDownbeat = rec.isMain && rec.countPosition === 1;

        const offsetBeats = rec.k + fracFor(rec.j, subCount, swingOn);
        const y = LINE_Y - REST_GAP_PX - SPEED * (offsetBeats * secondsPerBeat);
        const { w, h } = noteDims(rec.isMain, rec.isDownbeat, heightCap);
        rec.rectEl.setAttribute('width', String(w));
        rec.rectEl.setAttribute('height', String(h));
        rec.rectEl.setAttribute('x', String(CENTER_X - w / 2));
        rec.rectEl.setAttribute('y', String(y - h));
        rec.rectEl.setAttribute('class', noteFillClass(rec.isMain));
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
      } else if (!playing && phase === 'active') {
        phase = 'stopping';
        stopStartTime = now;
      } else if (!playing && phase === 'stopping') {
        if (now - stopStartTime >= CROSSFADE_SEC) phase = 'idle';
      }
      // playing && !prev: the scheduler's first slice hasn't actually fired
      // yet (a brief ~50ms window right after Play) -- leave phase as-is
      // and keep rendering whatever it already showed for those few frames.

      const liveGroup = liveGroupRef.current;
      const idleGroup = idleGroupRef.current;
      if (!liveGroup || !idleGroup) {
        rafId = requestAnimationFrame(frame);
        return;
      }

      if (phase === 'active' && prevPhase !== 'active') {
        // A fresh scheduler session (Play, whether from idle or mid-
        // crossfade) resets the scheduler's own beat numbering to 0, so
        // old note ids would collide with new ones at different real
        // positions -- start clean and pop straight to full brightness,
        // no fade-in.
        clearMap(liveNotesMap);
        clearMap(idleNotesMap);
        liveGroup.setAttribute('opacity', '1');
        idleGroup.setAttribute('opacity', '0');
      }

      // Also clear on 'active' with Count off -- a number left over from
      // before the user switched Count to "-" mid-play would otherwise
      // never get cleared, since it's only ever updated on a main-beat hit
      // and hits stop producing a countPosition once Count is off.
      if (phase !== 'active' || countLive === null) {
        hideCountNums();
      }

      if (phase === 'active') {
        const anchorTimeSec = prev!.time;
        const anchorBeat = prev!.beatNumber;

        const perBeatPx = SPEED * secondsPerBeat;
        const heightCap = computeHeightCap(perBeatPx, subCount, swingOn);
        const kFwd = Math.ceil((LINE_Y - TOP_Y) / perBeatPx) + 1;
        // No back-window needed: a note is removed the instant it crosses
        // (see below), and one behind the anchor would already have
        // crossed in an earlier frame -- real time only moves forward.
        const kMax = Math.ceil(anchorBeat + kFwd);
        const kMin = Math.max(0, Math.floor(anchorBeat));

        for (let k = kMin; k <= kMax; k++) {
          for (let j = 0; j < subCount; j++) {
            const id = `${k}_${j}`;
            if (!liveNotesMap.has(id)) {
              liveNotesMap.set(id, makeNoteRecord(liveGroup, k, j));
            }
          }
        }

        const minGapSec = minFracGap(subCount, swingOn) * secondsPerBeat;

        for (const [id, rec] of liveNotesMap) {
          if (rec.j >= subCount || rec.k < kMin || rec.k > kMax) {
            rec.groupEl.remove();
            liveNotesMap.delete(id);
            continue;
          }

          rec.countPosition = countLive !== null ? (rec.k % countLive) + 1 : null;
          rec.isDownbeat = rec.isMain && rec.countPosition === 1;

          const offsetBeats = rec.k - anchorBeat + fracFor(rec.j, subCount, swingOn);
          const predictedTimeSec = anchorTimeSec + offsetBeats * secondsPerBeat;

          if (predictedTimeSec <= now) {
            // Hit -- the click line flashes to mark it instead of the
            // note itself doing anything, and the note just disappears.
            triggerLineFlash(now, rec.isMain, minGapSec);
            if (rec.isMain && rec.countPosition !== null) {
              showCountNum(rec.countPosition, rec.k % 2 === 0);
            }
            rec.groupEl.remove();
            liveNotesMap.delete(id);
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

        liveGroup.setAttribute('opacity', '1');
        // Keep the dimmed ready layout continuously current (even though
        // it's invisible right now) so the crossfade has zero lag the
        // instant Stop is pressed.
        updateIdleLayout(secondsPerBeat, subCount, swingOn, countLive);
        updateLineFlash(now);
        rafId = requestAnimationFrame(frame);
        return;
      }

      // phase is 'stopping' or 'idle' -- live notes are frozen (no more
      // position updates); only their group opacity changes.
      if (phase === 'stopping') {
        const t = Math.min(1, (now - stopStartTime) / CROSSFADE_SEC);
        liveGroup.setAttribute('opacity', String(1 - t));
        idleGroup.setAttribute('opacity', String(IDLE_OPACITY * t));
      } else {
        liveGroup.setAttribute('opacity', '0');
        if (liveNotesMap.size > 0) clearMap(liveNotesMap);
        idleGroup.setAttribute('opacity', String(IDLE_OPACITY));
      }
      updateIdleLayout(secondsPerBeat, subCount, swingOn, countLive);
      updateLineFlash(now); // lets any flash still mid-decay from just before Stop finish naturally
      rafId = requestAnimationFrame(frame);
    }

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      clearMap(liveNotesMap);
      clearMap(idleNotesMap);
    };
  }, [getScheduler]);

  return (
    <div className="falling-notes">
      <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} className="falling-notes__svg" preserveAspectRatio="xMidYMid meet">
        <line x1={0} y1={LINE_Y} x2={VIEW_W} y2={LINE_Y} className="falling-notes__line" />
        <g ref={idleGroupRef} opacity={0} />
        <g ref={liveGroupRef} opacity={0}>
          <text ref={numLeftRef} x={COUNT_NUM_LEFT_X} y={COUNT_NUM_Y} textAnchor="middle" dominantBaseline="middle" className="falling-notes__count-num" />
          <text ref={numRightRef} x={COUNT_NUM_RIGHT_X} y={COUNT_NUM_Y} textAnchor="middle" dominantBaseline="middle" className="falling-notes__count-num" />
        </g>
        <line ref={lineFlashRef} x1={0} y1={LINE_Y} x2={VIEW_W} y2={LINE_Y} className="falling-notes__line-flash" opacity={0} />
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
// the plain 1/subCount spacing. Drives both the note height cap and the
// click-line flash duration cap, so neither ever overruns the real gap
// between hits.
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
