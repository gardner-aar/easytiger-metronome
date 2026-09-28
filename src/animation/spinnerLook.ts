// Settings > Advanced > Animations > Spinner: look options for the Spinner
// (SpinnerAnimation.tsx). One persisted object, like animFrameLook.ts. (The
// earlier one-turn-per-beat Spinner's style/circle/sizeByTempo/hierarchy keys
// are simply ignored now.)
export interface SpinnerLook {
  // Each dot's partner half a turn round, where the diameter's other end is
  // at that moment -- including a 6 o'clock dot for the beat.
  shadowDots: boolean;
}

export const DEFAULT_SPINNER_LOOK: SpinnerLook = {
  shadowDots: false,
};

export function normalizeSpinnerLook(v: unknown): SpinnerLook {
  const p = typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {};
  return { shadowDots: typeof p.shadowDots === 'boolean' ? p.shadowDots : DEFAULT_SPINNER_LOOK.shadowDots };
}
