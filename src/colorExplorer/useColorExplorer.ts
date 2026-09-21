import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { PaletteKey } from '../settings/explorerPalettes';
import type { Theme } from '../settings/theme';
import { drawNext, isReadableCombo } from './deck';
import {
  comboKey,
  loadExplorerState,
  saveExplorerState,
  type Combo,
  type DeckKind,
  type DeckPool,
  type ExplorerState,
  type ResolvedMode,
  type Vote,
} from './explorerState';
import { buildVoteExport, type ExportMeta } from './voteExport';

const SAVE_DEBOUNCE_MS = 300;
// Long enough to see the vote button register, short enough to keep pace.
const AUTO_ADVANCE_MS = 220;

export interface ExplorerStart extends Combo {
  // The Theme setting the tester was on; the explorer can flip it while open
  // (the app restores it on close -- see MainScreen).
  theme: Theme;
}

function useSystemDark(): boolean {
  const [dark, setDark] = useState(() => window.matchMedia('(prefers-color-scheme: dark)').matches);
  useEffect(() => {
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const onChange = () => setDark(mq.matches);
    mq.addEventListener('change', onChange);
    return () => mq.removeEventListener('change', onChange);
  }, []);
  return dark;
}

// State and actions for the Color Explorer (docs/color-explorer.md). It does
// not touch the app's saved Color settings: while it's open, MainScreen shows
// `current` / `themePick` as a PREVIEW over them, and only "Use this" writes
// them back.
export function useColorExplorer() {
  const [state, setState] = useState<ExplorerState>(loadExplorerState);
  const [active, setActive] = useState(false);
  const [nav, setNav] = useState<{ history: Combo[]; cursor: number }>({ history: [], cursor: -1 });
  const [themePick, setThemePick] = useState<Theme>('system');
  // The deck ran out of unvoted candidates for the current settings.
  const [exhausted, setExhausted] = useState(false);
  const systemDark = useSystemDark();

  const mode: ResolvedMode = themePick === 'system' ? (systemDark ? 'dark' : 'light') : themePick;
  const current: Combo | null = active ? (nav.history[nav.cursor] ?? null) : null;
  const currentKey = current ? comboKey(current, mode) : null;

  // A combination counts as seen once it's on screen in a mode.
  useEffect(() => {
    if (!currentKey) return;
    setState((s) => (s.seen[currentKey] ? s : { ...s, seen: { ...s.seen, [currentKey]: true } }));
  }, [currentKey]);

  const isFirstSave = useRef(true);
  useEffect(() => {
    if (isFirstSave.current) {
      isFirstSave.current = false;
      return;
    }
    const timer = setTimeout(() => saveExplorerState(state), SAVE_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [state]);

  const advanceTimer = useRef<number | undefined>(undefined);
  const cancelAdvance = useCallback(() => window.clearTimeout(advanceTimer.current), []);
  useEffect(() => cancelAdvance, [cancelAdvance]);

  const begin = useCallback((start: ExplorerStart) => {
    setNav({ history: [{ main: start.main, anim: start.anim }], cursor: 0 });
    setThemePick(start.theme);
    setExhausted(false);
    setActive(true);
  }, []);

  const end = useCallback(() => {
    cancelAdvance();
    setActive(false);
  }, [cancelAdvance]);

  const next = useCallback(() => {
    cancelAdvance();
    if (!current) return;
    if (nav.cursor < nav.history.length - 1) {
      setNav({ ...nav, cursor: nav.cursor + 1 });
      return;
    }
    const c = drawNext(state, mode, current);
    if (!c) {
      setExhausted(true);
      return;
    }
    setExhausted(false);
    setNav({ history: [...nav.history, c], cursor: nav.history.length });
  }, [cancelAdvance, current, nav, state, mode]);

  const back = useCallback(() => {
    cancelAdvance();
    setExhausted(false);
    setNav((n) => (n.cursor > 0 ? { ...n, cursor: n.cursor - 1 } : n));
  }, [cancelAdvance]);

  // Always the latest `next`, for the auto-advance timer.
  const nextRef = useRef(next);
  useEffect(() => {
    nextRef.current = next;
  }, [next]);

  // Show a specific combination (picked from a list). Refused, with the
  // deck's own gate, if it isn't readable -- which no combination in the shipped
  // set should ever be (npm run audit:palette), so this is belt and braces.
  const show = useCallback(
    (c: Combo) => {
      if (!isReadableCombo(c)) return;
      cancelAdvance();
      setExhausted(false);
      setNav((n) => ({ history: [...n.history.slice(0, n.cursor + 1), c], cursor: n.cursor + 1 }));
    },
    [cancelAdvance],
  );

  const setMain = useCallback((main: PaletteKey) => current && show({ ...current, main }), [current, show]);
  const setAnim = useCallback((anim: PaletteKey) => current && show({ ...current, anim }), [current, show]);
  const matchAnimToMain = useCallback(() => current && show({ main: current.main, anim: current.main }), [current, show]);

  // Tapping the vote already cast clears it.
  const vote = useCallback(
    (v: Vote) => {
      if (!currentKey) return;
      const isNew = state.votes[currentKey] !== v;
      setState((s) => {
        const votes = { ...s.votes };
        if (votes[currentKey] === v) delete votes[currentKey];
        else votes[currentKey] = v;
        return { ...s, votes };
      });
      cancelAdvance();
      if (isNew && state.autoAdvance) {
        advanceTimer.current = window.setTimeout(() => nextRef.current(), AUTO_ADVANCE_MS);
      }
    },
    [cancelAdvance, currentKey, state.autoAdvance, state.votes],
  );

  const update = useCallback((patch: Partial<ExplorerState>) => {
    setExhausted(false);
    setState((s) => ({ ...s, ...patch }));
  }, []);

  const resetVotes = useCallback(() => setState((s) => ({ ...s, votes: {}, seen: {} })), []);

  const exportText = useCallback((meta: Omit<ExportMeta, 'now'>) => buildVoteExport(state, { ...meta, now: new Date() }), [state]);

  return useMemo(
    () => ({
      state,
      active,
      current,
      mode,
      themePick,
      exhausted,
      canBack: nav.cursor > 0,
      currentVote: currentKey ? state.votes[currentKey] : undefined,
      begin,
      end,
      next,
      back,
      vote,
      setMain,
      setAnim,
      matchAnimToMain,
      setThemePick,
      setLockMain: (lockMain: boolean) => update({ lockMain }),
      setLockAnim: (lockAnim: boolean) => update({ lockAnim }),
      setKind: (kind: DeckKind) => update({ kind }),
      setPool: (pool: DeckPool) => update({ pool }),
      setAutoAdvance: (autoAdvance: boolean) => update({ autoAdvance }),
      resetVotes,
      exportText,
    }),
    [state, active, current, mode, themePick, exhausted, nav.cursor, currentKey, begin, end, next, back, vote, setMain, setAnim, matchAnimToMain, update, resetVotes, exportText],
  );
}

export type ColorExplorer = ReturnType<typeof useColorExplorer>;
