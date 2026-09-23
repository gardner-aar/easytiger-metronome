// Settings > Advanced > BPM Dial & Tap: look tests for the thumb and arc,
// one persisted object like playButtonLook.ts. The thumb's outline is always
// the Strong shade (--accent-text), matching the BPM number.
export interface DialLook {
  thumbFilled: boolean; // solid Strong dot instead of a page-colored center
  thumbGap: boolean; // page-colored ring around the thumb, lifting it off the arc
  // Gap only on the higher-BPM side, so the thumb stays joined to the filled
  // arc behind it and reads as its leading edge. Only acts with thumbGap.
  thumbGapHigherOnly: boolean;
  arcStrong: boolean; // progress arc in the Strong shade too, one gauge with the thumb
}

export const DEFAULT_DIAL_LOOK: DialLook = {
  thumbFilled: false,
  thumbGap: false,
  thumbGapHigherOnly: false,
  arcStrong: false,
};

// Per-field fallback, so one bad or missing field doesn't reset the rest.
export function normalizeDialLook(v: unknown): DialLook {
  const p = typeof v === 'object' && v !== null ? (v as Record<string, unknown>) : {};
  const out = { ...DEFAULT_DIAL_LOOK };
  for (const key of Object.keys(out) as (keyof DialLook)[]) {
    if (typeof p[key] === 'boolean') out[key] = p[key];
  }
  return out;
}

// Thumb geometry in SVG units (the dial's viewBox is 320 across).
export function thumbGeometry(dragging: boolean) {
  const r = dragging ? 12 : 10;
  const stroke = 3;
  // The gap ring: a --bg stroke behind the thumb reaching GAP past its outline.
  const GAP = 3;
  return { r, stroke, haloWidth: stroke + 2 * GAP };
}
