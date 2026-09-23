import { MM_TICKS } from './constants';

// When the dial's detent sound fires (audio/dialDetent.ts plays it). Pure so
// it can be checked without a browser.
//
// Rules:
// - Only a turn that lands on or passes over an MM tick clicks, and at most
//   ONE click per pointer event -- a direct-mode jump from 40 to 240 is one
//   event, not 43 clicks. The click is for the tick nearest where it ended.
// - Hysteresis: after a tick clicks, it can't click again until the value has
//   moved DETENT_REARM_BPM away from it (or a different tick clicked), so a
//   finger hovering on 119/120 doesn't machine-gun. A move that passes
//   strictly through it (121 -> 119, turning back) always counts: that's a
//   real second crossing, not jitter.
// - A minimum gap between clicks (DETENT_MIN_GAP_MS) for very fast spins; a
//   skipped click just doesn't play.
// Touchdowns (a direct-mode press, the second tap of a double-tap) are not
// crossings: they only click when they land exactly on an MM value --
// see detentOnJump.

export const DETENT_REARM_BPM = 2;
export const DETENT_MIN_GAP_MS = 35;

const MM_TICK_SET = new Set(MM_TICKS);

export interface DetentState {
  // The tick that last clicked, and whether it has re-armed yet.
  lastTick: number | null;
  armed: boolean;
  lastT: number;
}

export function initialDetentState(): DetentState {
  return { lastTick: null, armed: true, lastT: -Infinity };
}

function rearm(state: DetentState, value: number): void {
  if (state.lastTick !== null && Math.abs(value - state.lastTick) >= DETENT_REARM_BPM) state.armed = true;
}

function fire(state: DetentState, tick: number, now: number, passedThrough = false): number | null {
  if (tick === state.lastTick && !state.armed && !passedThrough) return null;
  if (now - state.lastT < DETENT_MIN_GAP_MS) return null;
  state.lastTick = tick;
  state.armed = false;
  state.lastT = now;
  return tick;
}

// A continuous turn from prev to next. Mutates state; returns the tick to
// click, or null.
export function detentOnMove(state: DetentState, prev: number, next: number, now: number): number | null {
  rearm(state, next);
  if (next === prev) return null;
  let crossed: number | null = null;
  if (next > prev) {
    for (const t of MM_TICKS) if (t > prev && t <= next) crossed = t;
  } else {
    for (const t of MM_TICKS) if (t < prev && t >= next && crossed === null) crossed = t;
  }
  if (crossed === null) return null;
  const passedThrough = Math.min(prev, next) < crossed && crossed < Math.max(prev, next);
  return fire(state, crossed, now, passedThrough);
}

// A jump (touchdown) to value: clicks only if it lands exactly on an MM value
// it wasn't already on.
export function detentOnJump(state: DetentState, prev: number, value: number, now: number): number | null {
  rearm(state, value);
  if (value === prev || !MM_TICK_SET.has(value)) return null;
  return fire(state, value, now);
}

// Settings > Advanced > BPM Dial & Tap > MM Highlight: how the dial marks a
// BPM that sits on an MM value (BPMDial.tsx).
export type MmHighlight = 'off' | 'tick' | 'thumb';

export const MM_HIGHLIGHT_OPTIONS: readonly { key: MmHighlight; label: string }[] = [
  { key: 'off', label: 'Off' },
  { key: 'tick', label: 'Tick + Label' },
  { key: 'thumb', label: 'Tick + Label + Thumb' },
];

export function isMmHighlight(v: unknown): v is MmHighlight {
  return MM_HIGHLIGHT_OPTIONS.some(({ key }) => key === v);
}
