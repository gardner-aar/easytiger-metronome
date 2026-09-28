// Settings > Advanced > Animations > Spinner: look options for the Spinner
// (SpinnerAnimation.tsx). One persisted object, like animFrameLook.ts. (The
// earlier one-turn-per-beat Spinner's style/circle/sizeByTempo/hierarchy keys
// are simply ignored now.)

// What marks the diameter's active end -- the one at 12 o'clock when Play
// starts (2026-09-27, on trial).
export type SpinnerPointer = 'none' | 'triangle' | 'chevron' | 'needle';

export const SPINNER_POINTER_OPTIONS: readonly { key: SpinnerPointer; label: string }[] = [
  { key: 'none', label: 'None' },
  { key: 'triangle', label: 'Triangle' },
  { key: 'chevron', label: 'Arrow' },
  { key: 'needle', label: 'Needle' },
];

// The click markers on the circle: dots, or triangles pointing in at the
// center (2026-09-27, on trial) -- the diameter looks like it flicks them.
export type SpinnerMarker = 'dot' | 'triangle';

export const SPINNER_MARKER_OPTIONS: readonly { key: SpinnerMarker; label: string }[] = [
  { key: 'triangle', label: 'Triangles (pointing in)' },
  { key: 'dot', label: 'Dots' },
];

export interface SpinnerLook {
  marker: SpinnerMarker;
  // A marker rings briefly -- a small sideways wobble -- when the diameter
  // flicks it.
  vibrate: boolean;
  // Each dot's partner half a turn round, where the diameter's other end is
  // at that moment -- including a 6 o'clock dot for the beat.
  shadowDots: boolean;
  // Shadow dots drawn exactly like the dots they partner (true), or paler.
  shadowSolid: boolean;
  pointer: SpinnerPointer;
  // Subdivision dots light as their click sounds.
  subFlash: boolean;
}

export const DEFAULT_SPINNER_LOOK: SpinnerLook = {
  marker: 'triangle',
  vibrate: true,
  shadowDots: false,
  shadowSolid: true,
  pointer: 'triangle',
  subFlash: true,
};

export function normalizeSpinnerLook(v: unknown): SpinnerLook {
  const p = typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {};
  const out = { ...DEFAULT_SPINNER_LOOK };
  for (const key of ['vibrate', 'shadowDots', 'shadowSolid', 'subFlash'] as const) {
    if (typeof p[key] === 'boolean') out[key] = p[key];
  }
  if (SPINNER_MARKER_OPTIONS.some((o) => o.key === p.marker)) out.marker = p.marker as SpinnerMarker;
  if (SPINNER_POINTER_OPTIONS.some((o) => o.key === p.pointer)) out.pointer = p.pointer as SpinnerPointer;
  return out;
}
