// The Color Explorer's persisted state: the votes a tester has cast, which
// combinations they've been shown, and the deck settings. A temporary beta
// feature (docs/color-explorer.md), so it lives under its OWN localStorage key
// rather than in appState.ts's blob -- deleting the feature leaves nothing
// behind in the app's real settings.
//
// The unit of a vote is exactly what the tester SEES: the main palette, the
// animation palette, and Light or Dark. The same pair can deserve a different
// verdict in Dark, so `apricot|teal|L` and `apricot|teal|D` are separate.

import { ALL_KEYS, isPaletteKey, type PaletteKey } from '../settings/explorerPalettes.ts';

export type Vote = 'up' | 'meh' | 'down';
export type ResolvedMode = 'light' | 'dark';

export interface Combo {
  main: PaletteKey;
  anim: PaletteKey;
}

// 'matched': the same palette on both areas (the first pass: 30 per mode).
// 'mixed': a different palette on each. Only applies while neither side is locked.
export type DeckKind = 'matched' | 'mixed';
// 'liked': draw only from palettes the tester gave a matched 👍 or 😐 in this mode.
export type DeckPool = 'all' | 'liked';

export interface ExplorerState {
  votes: Record<string, Vote>;
  // Combinations that have been on screen (voted or not), so the deck serves
  // unseen ones first.
  seen: Record<string, true>;
  lockMain: boolean;
  lockAnim: boolean;
  kind: DeckKind;
  pool: DeckPool;
  autoAdvance: boolean;
  // Anonymous, random, made once per install: lets scripts/tallyVotes.ts keep
  // only a tester's LATEST export when they share more than once. Not tied to
  // any person or account.
  testerId: string;
}

function newTesterId(): string {
  return Math.random().toString(36).slice(2, 8);
}

export const DEFAULT_EXPLORER_STATE: ExplorerState = {
  votes: {},
  seen: {},
  lockMain: false,
  lockAnim: false,
  kind: 'matched',
  pool: 'all',
  autoAdvance: true,
  testerId: '',
};

const STORAGE_KEY = 'm4teachers.colorExplorer.v1';

const MODE_CODE: Record<ResolvedMode, string> = { light: 'L', dark: 'D' };

export function comboKey(c: Combo, mode: ResolvedMode): string {
  return `${c.main}|${c.anim}|${MODE_CODE[mode]}`;
}

export function parseComboKey(s: string): { combo: Combo; mode: ResolvedMode } | null {
  const [main, anim, m, extra] = s.split('|');
  if (extra !== undefined || !isPaletteKey(main) || !isPaletteKey(anim)) return null;
  if (m !== 'L' && m !== 'D') return null;
  return { combo: { main, anim }, mode: m === 'L' ? 'light' : 'dark' };
}

const VALID_VOTES: readonly Vote[] = ['up', 'meh', 'down'];
const isVote = (v: unknown): v is Vote => VALID_VOTES.includes(v as Vote);

// Same field-by-field defensive read as appState.ts: localStorage is an
// external boundary, and a palette that no longer exists (the explorer set was
// retuned) just drops its votes instead of breaking the load.
export function loadExplorerState(): ExplorerState {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_EXPLORER_STATE, testerId: newTesterId() };
    const p: unknown = JSON.parse(raw);
    if (typeof p !== 'object' || p === null) return { ...DEFAULT_EXPLORER_STATE, testerId: newTesterId() };
    const s = p as Record<string, unknown>;
    const votes: Record<string, Vote> = {};
    if (typeof s.votes === 'object' && s.votes !== null) {
      for (const [k, v] of Object.entries(s.votes)) if (parseComboKey(k) && isVote(v)) votes[k] = v;
    }
    const seen: Record<string, true> = {};
    if (typeof s.seen === 'object' && s.seen !== null) {
      for (const k of Object.keys(s.seen)) if (parseComboKey(k)) seen[k] = true;
    }
    return {
      votes,
      seen,
      lockMain: typeof s.lockMain === 'boolean' ? s.lockMain : DEFAULT_EXPLORER_STATE.lockMain,
      lockAnim: typeof s.lockAnim === 'boolean' ? s.lockAnim : DEFAULT_EXPLORER_STATE.lockAnim,
      kind: s.kind === 'matched' || s.kind === 'mixed' ? s.kind : DEFAULT_EXPLORER_STATE.kind,
      pool: s.pool === 'all' || s.pool === 'liked' ? s.pool : DEFAULT_EXPLORER_STATE.pool,
      autoAdvance: typeof s.autoAdvance === 'boolean' ? s.autoAdvance : DEFAULT_EXPLORER_STATE.autoAdvance,
      testerId: typeof s.testerId === 'string' && s.testerId ? s.testerId : newTesterId(),
    };
  } catch {
    return { ...DEFAULT_EXPLORER_STATE, testerId: newTesterId() };
  }
}

export function saveExplorerState(state: ExplorerState): void {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Quota / private browsing: votes are still in memory and can be shared.
  }
}

// How many combinations exist per mode, for the progress readout.
export const MATCHED_PER_MODE = ALL_KEYS.length;
