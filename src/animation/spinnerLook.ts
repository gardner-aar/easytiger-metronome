// Settings > Advanced > Animations > Spinner (2026-09-27): look tests for the
// Spinner (SpinnerAnimation.tsx), to try on a phone. One persisted object,
// like animFrameLook.ts.

// Pie: a translucent pie fills and erases on alternate beats (no hand).
// Hand: a clock-like hand. On trial (2026-09-27).
export type SpinnerStyle = 'pie' | 'hand';

export const SPINNER_STYLE_OPTIONS: readonly { key: SpinnerStyle; label: string }[] = [
  { key: 'pie', label: 'Pie' },
  { key: 'hand', label: 'Hand' },
];

export interface SpinnerLook {
  style: SpinnerStyle;
  // A pale ring through the dots -- one per distance in use.
  circle: boolean;
  // The whole spinner shrinks as the tempo rises (a slower tempo is a longer
  // beat, so a longer path), snapped to the nearest MM value.
  sizeByTempo: boolean;
  // Weaker clicks sit closer in: the beat farthest out, then "&", then "e"/"a"
  // and triplet clicks.
  hierarchy: boolean;
}

export const DEFAULT_SPINNER_LOOK: SpinnerLook = {
  style: 'pie',
  circle: false,
  sizeByTempo: false,
  hierarchy: true,
};

export function normalizeSpinnerLook(v: unknown): SpinnerLook {
  const p = typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {};
  const out = { ...DEFAULT_SPINNER_LOOK };
  for (const key of ['circle', 'sizeByTempo', 'hierarchy'] as const) {
    if (typeof p[key] === 'boolean') out[key] = p[key];
  }
  if (SPINNER_STYLE_OPTIONS.some((o) => o.key === p.style)) out.style = p.style as SpinnerStyle;
  return out;
}
