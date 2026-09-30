// Settings > Advanced > Animations > Animation Row (2026-09-29, a look test):
// the Animation Row's (AnimControlsRow.tsx) sizing, one persisted object, set
// as CSS variables on .anim-controls. For trying the row on a phone; once it's
// settled the winners become plain CSS and this goes.

// Button height (px). The pattern row below is 44; lower gives the animation
// that much more room.
export const ANIM_ROW_HEIGHT_RANGE = { min: 32, max: 44, step: 1 };
// Space above and below the divider line (px).
export const ANIM_ROW_DIVIDER_SPACING_RANGE = { min: 4, max: 16, step: 1 };
// The buttons' left/right padding (px): less shows more of "Pendulum" before
// the ellipsis.
export const ANIM_ROW_PADDING_RANGE = { min: 6, max: 12, step: 1 };

export interface AnimRowLook {
  height: number;
  dividerSpacing: number;
  divider: boolean;
  padding: number;
}

export const DEFAULT_ANIM_ROW_LOOK: AnimRowLook = {
  height: 40,
  dividerSpacing: 8,
  divider: true,
  padding: 10,
};

function inRange(v: unknown, r: { min: number; max: number }): v is number {
  return typeof v === 'number' && Number.isFinite(v) && v >= r.min && v <= r.max;
}

export function normalizeAnimRowLook(v: unknown): AnimRowLook {
  const p = typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {};
  const out = { ...DEFAULT_ANIM_ROW_LOOK };
  if (inRange(p.height, ANIM_ROW_HEIGHT_RANGE)) out.height = p.height;
  if (inRange(p.dividerSpacing, ANIM_ROW_DIVIDER_SPACING_RANGE)) out.dividerSpacing = p.dividerSpacing;
  if (typeof p.divider === 'boolean') out.divider = p.divider;
  if (inRange(p.padding, ANIM_ROW_PADDING_RANGE)) out.padding = p.padding;
  return out;
}
