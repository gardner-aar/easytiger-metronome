// What the Color Explorer shows next. Pure: state in, a combination out.
//
// Uniformly random over what's left -- deliberately NOT weighted by what the
// tester has liked so far, which would skew the votes toward whatever was
// liked first. The only steering is the tester's own explicit settings (lock a
// side, restrict to their liked palettes, matched vs mixed).
//
// Every candidate is gated on isReadable() (the audit's rules, in code), so an
// unreadable combination can't be drawn even if a palette were retuned badly
// and nobody re-ran `npm run audit:palette`.

import { ALL_KEYS, ALL_PALETTES, type PaletteKey } from '../settings/explorerPalettes';
import { isReadable } from '../settings/paletteChecks';
import { comboKey, type Combo, type ExplorerState, type ResolvedMode } from './explorerState';

const readableCache = new Map<string, boolean>();

// Readable in both Light and Dark (the tester can flip the mode any time).
export function isReadableCombo(c: Combo): boolean {
  const k = `${c.main}|${c.anim}`;
  let ok = readableCache.get(k);
  if (ok === undefined) {
    ok = isReadable(ALL_PALETTES[c.main], ALL_PALETTES[c.anim]);
    readableCache.set(k, ok);
  }
  return ok;
}

// Palettes the tester gave a matched (same on both areas) 👍 or 😐 in this mode.
export function likedPalettes(state: ExplorerState, mode: ResolvedMode): PaletteKey[] {
  return ALL_KEYS.filter((k) => {
    const v = state.votes[comboKey({ main: k, anim: k }, mode)];
    return v === 'up' || v === 'meh';
  });
}

// "Liked" needs at least two palettes to mix; below that it quietly means "all".
export function effectivePool(state: ExplorerState, mode: ResolvedMode): PaletteKey[] {
  if (state.pool === 'liked') {
    const liked = likedPalettes(state, mode);
    if (liked.length >= 2) return liked;
  }
  return ALL_KEYS;
}

// Combinations the deck can still serve from `current`: not yet voted in this
// mode, not the one on screen, and readable. Locks pin a side to what's on
// screen now.
export function candidates(state: ExplorerState, mode: ResolvedMode, current: Combo): Combo[] {
  const pool = effectivePool(state, mode);
  const mains = state.lockMain ? [current.main] : pool;
  const anims = state.lockAnim ? [current.anim] : pool;
  const free = !state.lockMain && !state.lockAnim;
  const out: Combo[] = [];
  for (const main of mains) {
    for (const anim of anims) {
      if (free && (state.kind === 'matched') !== (main === anim)) continue;
      const c = { main, anim };
      if (main === current.main && anim === current.anim) continue;
      if (state.votes[comboKey(c, mode)]) continue;
      if (!isReadableCombo(c)) continue;
      out.push(c);
    }
  }
  return out;
}

// Next combination, or null when the deck is exhausted. Unseen ones first,
// then ones that were shown but skipped without a vote.
export function drawNext(
  state: ExplorerState,
  mode: ResolvedMode,
  current: Combo,
  rng: () => number = Math.random,
): Combo | null {
  const left = candidates(state, mode, current);
  if (left.length === 0) return null;
  const unseen = left.filter((c) => !state.seen[comboKey(c, mode)]);
  const from = unseen.length > 0 ? unseen : left;
  return from[Math.floor(rng() * from.length)];
}

export interface Progress {
  voted: number;
  up: number;
  meh: number;
  down: number;
  // Matched (same palette on both areas) votes in this mode, of MATCHED_PER_MODE.
  matchedInMode: number;
}

export function progress(state: ExplorerState, mode: ResolvedMode): Progress {
  const p: Progress = { voted: 0, up: 0, meh: 0, down: 0, matchedInMode: 0 };
  const suffix = mode === 'light' ? '|L' : '|D';
  for (const [k, v] of Object.entries(state.votes)) {
    p.voted++;
    p[v]++;
    if (k.endsWith(suffix)) {
      const [main, anim] = k.split('|');
      if (main === anim) p.matchedInMode++;
    }
  }
  return p;
}
