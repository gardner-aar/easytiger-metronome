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
// Notes are created a little above the top edge (so they don't visibly pop
// in) and culled a little below the bottom edge (so they finish fading
// before disappearing) -- the SVG itself clips to the viewBox via CSS
// overflow:hidden, so nothing outside 0..VIEW_H is ever actually visible.
const TOP_Y = -10;
const CULL_Y = VIEW_H + 30;
const FADE_START_Y = LINE_Y + 25;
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
  textEl: SVGTextElement;
  k: number;
  j: number;
  isMain: boolean;
  isDownbeat: boolean;
  countPosition: number | null;
  // Once a note's predicted time has passed, its crossing time is frozen
  // (see the frame loop) so a later bpm change only reflows notes still
  // above the line, never ones already falling past it.
  crossed: boolean;
  crossTimeSec: number;
}

// Reads the audio clock directly every frame rather than reacting to React
// state or the scheduler's own lookahead queue, per CLAUDE.md's animation-
// sync rule: a note's position is derived from the most recent *actually
// fired* beat (scheduler.getRecentBeats()) plus the live bpm, never from
// getRecentBeats()'s next (not-yet-fired) entry. Notes are plain SVG
// elements created/positioned imperatively via refs, bypassing render
// entirely, the same pattern PendulumAnimation.tsx uses for its rod.
export function FallingNotesAnimation({ isPlaying, getScheduler, count, subdivision, swing }: FallingNotesAnimationProps) {
  const groupRef = useRef<SVGGElement | null>(null);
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
    // True only while there's a real, already-fired beat to anchor to.
    // Flips false->true on Play (once the scheduler's first slice has
    // actually fired) and true->false on Stop -- each flip clears the note
    // map so the piano roll snaps to a clean canonical layout rather than
    // trying to preserve or resume mid-pattern positions.
    const wasActiveRef = { current: false };

    function clearNotes() {
      for (const rec of notesMapRef.current.values()) rec.groupEl.remove();
      notesMapRef.current.clear();
    }

    function frame() {
      const scheduler = getScheduler();
      const now = getAudioContext().currentTime;
      const prev = mostRecentBeat(getScheduler, now);
      const active = isPlayingRef.current && prev !== null;

      if (active !== wasActiveRef.current) {
        clearNotes();
        wasActiveRef.current = active;
      }

      const group = groupRef.current;
      if (!group) {
        rafId = requestAnimationFrame(frame);
        return;
      }

      const bpmLive = scheduler.getBpm();
      const secondsPerBeat = 60 / bpmLive;
      const subCount = subdivisionRef.current ?? 1;
      const swingOn = swingRef.current;
      const countLive = countRef.current;

      // Idle (never played yet, or just stopped): anchor at a virtual
      // beat 0 at virtual time 0, and freeze "now" at that same instant --
      // every not-yet-crossed note then sits at its natural resting spacing
      // for the live bpm, with nothing ever crossing the line. This is what
      // keeps the piano roll laid out correctly before the very first Play.
      const anchorTime = active && prev ? prev.time : 0;
      const anchorK = active && prev ? prev.beatNumber : 0;
      const nowRef = active ? now : 0;

      const perBeatPx = SPEED * secondsPerBeat;
      const kFwd = Math.ceil((LINE_Y - TOP_Y) / perBeatPx) + 1;
      const kBack = active ? Math.ceil((CULL_Y - LINE_Y) / perBeatPx) + 1 : 0;
      const kMax = anchorK + kFwd;
      const kMin = Math.max(0, anchorK - kBack);

      for (let k = kMin; k <= kMax; k++) {
        for (let j = 0; j < subCount; j++) {
          const id = `${k}_${j}`;
          if (!notesMapRef.current.has(id)) {
            const rec = makeNoteRecord(group, k, j);
            notesMapRef.current.set(id, rec);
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

        const offsetBeats = rec.k - anchorK + fracFor(rec.j, subCount, swingOn);
        const predictedTimeSec = anchorTime + offsetBeats * secondsPerBeat;

        if (!rec.crossed && predictedTimeSec <= nowRef) {
          rec.crossed = true;
          rec.crossTimeSec = predictedTimeSec;
        }

        const y = rec.crossed
          ? LINE_Y + SPEED * (nowRef - rec.crossTimeSec)
          : LINE_Y - SPEED * (predictedTimeSec - nowRef);

        if (y > CULL_Y || y < TOP_Y - 20) {
          rec.groupEl.remove();
          notesMapRef.current.delete(id);
          continue;
        }

        const { w, h } = noteDims(rec.isMain, rec.isDownbeat);
        rec.rectEl.setAttribute('width', String(w));
        rec.rectEl.setAttribute('height', String(h));
        rec.rectEl.setAttribute('x', String(CENTER_X - w / 2));
        rec.rectEl.setAttribute('y', String(y - h));
        rec.rectEl.setAttribute('class', noteFillClass(rec.isMain, active));

        const showNumber = active && rec.isMain && rec.countPosition !== null;
        rec.textEl.textContent = showNumber ? String(rec.countPosition) : '';
        rec.textEl.setAttribute('x', String(CENTER_X));
        rec.textEl.setAttribute('y', String(y - h / 2));

        const opacity = y > FADE_START_Y ? Math.max(0, 1 - (y - FADE_START_Y) / (CULL_Y - FADE_START_Y)) : 1;
        rec.groupEl.setAttribute('opacity', String(opacity));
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

function noteDims(isMain: boolean, isDownbeat: boolean): { w: number; h: number } {
  const w = isDownbeat ? DOWNBEAT_W : isMain ? MAIN_W : SUB_W;
  const h = isMain ? (isDownbeat ? DOWNBEAT_H : MAIN_H) : SUB_H;
  return { w, h };
}

function noteFillClass(isMain: boolean, active: boolean): string {
  if (isMain) return active ? 'falling-notes__note falling-notes__note--main' : 'falling-notes__note falling-notes__note--main-idle';
  return active ? 'falling-notes__note falling-notes__note--sub' : 'falling-notes__note falling-notes__note--sub-idle';
}

function makeNoteRecord(parent: SVGGElement, k: number, j: number): NoteRecord {
  const groupEl = document.createElementNS(SVG_NS, 'g');
  const rectEl = document.createElementNS(SVG_NS, 'rect');
  rectEl.setAttribute('rx', '3');
  const textEl = document.createElementNS(SVG_NS, 'text');
  textEl.setAttribute('text-anchor', 'middle');
  textEl.setAttribute('dominant-baseline', 'central');
  textEl.setAttribute('class', 'falling-notes__note-num');
  groupEl.appendChild(rectEl);
  groupEl.appendChild(textEl);
  parent.appendChild(groupEl);
  return {
    groupEl,
    rectEl,
    textEl,
    k,
    j,
    isMain: j === 0,
    isDownbeat: false,
    countPosition: null,
    crossed: false,
    crossTimeSec: 0,
  };
}
