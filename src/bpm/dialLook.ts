// The dial thumb's geometry. The thumb/arc look tests that used to live here
// (Thumb: Filled, Gap Ring, Gap Higher Side Only, Arc: Strong Color) were
// settled on 2026-09-25 and folded into BPMDial.css: a page-colored thumb in
// a Strong outline, no gap ring, and the arc in the Strong shade.

// Thumb geometry in SVG units (the dial's viewBox is 320 across).
export function thumbGeometry(dragging: boolean) {
  const r = dragging ? 12 : 10;
  const stroke = 3;
  return { r, stroke };
}
