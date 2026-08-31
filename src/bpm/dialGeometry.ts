import { MAX_BPM, MIN_BPM, MM_TICKS } from './constants';

// How many MM ticks get a text label -- independent of how many ticks exist
// on the dial (MM_TICKS.length), which is much denser.
export const NUM_MM_LABELS = 10;

export interface TickAnchor {
  bpm: number;
  angle: number;
}

// Builds the tick/thumb angle for every MM tick, blending between "placed by
// raw BPM value" (spacing=0, matches the old fixed-linear dial) and "placed
// at equal angular intervals by index" (spacing=1, MM values evenly spread).
// Anchors come out sorted ascending by both bpm and angle, since both
// component mappings are monotonic in tick order.
export function buildTickAnchors(startAngle: number, sweep: number, spacing: number): TickAnchor[] {
  const n = MM_TICKS.length;
  return MM_TICKS.map((bpm, i) => {
    const angleByBpm = startAngle + ((bpm - MIN_BPM) / (MAX_BPM - MIN_BPM)) * sweep;
    const angleByIndex = startAngle + (i / (n - 1)) * sweep;
    return { bpm, angle: angleByBpm * (1 - spacing) + angleByIndex * spacing };
  });
}

// Chooses which MM ticks get a text label, blending between "evenly spaced
// by BPM value" (spacing=0) and "evenly spaced by tick index" (spacing=1).
// Independent of the tick/thumb spacing above -- callers position the chosen
// labels using whatever anchors are current so they always sit on their tick.
export function chooseLabeledTicks(spacing: number): ReadonlySet<number> {
  const n = MM_TICKS.length;
  const chosen = new Set<number>();
  for (let i = 0; i < NUM_MM_LABELS; i++) {
    const frac = i / (NUM_MM_LABELS - 1);
    const targetByBpm = MIN_BPM + frac * (MAX_BPM - MIN_BPM);
    const targetByIndex = MM_TICKS[Math.round(frac * (n - 1))];
    const blended = targetByBpm * (1 - spacing) + targetByIndex * spacing;
    let best = MM_TICKS[0];
    let bestDist = Infinity;
    for (const t of MM_TICKS) {
      const d = Math.abs(t - blended);
      if (d < bestDist) {
        bestDist = d;
        best = t;
      }
    }
    chosen.add(best);
  }
  return chosen;
}

// Piecewise-linear interpolation over the anchor table.
export function bpmToAngle(bpm: number, anchors: readonly TickAnchor[]): number {
  const v = Math.min(MAX_BPM, Math.max(MIN_BPM, bpm));
  if (v <= anchors[0].bpm) return anchors[0].angle;
  for (let i = 0; i < anchors.length - 1; i++) {
    const a = anchors[i];
    const b = anchors[i + 1];
    if (v >= a.bpm && v <= b.bpm) {
      const t = (v - a.bpm) / (b.bpm - a.bpm);
      return a.angle + t * (b.angle - a.angle);
    }
  }
  return anchors[anchors.length - 1].angle;
}

// Normalizes a raw 0-360 pointer angle into [startAngle, endAngle] (clamping
// the bottom gap to whichever end is nearer), then inverts the anchor table's
// piecewise-linear angle->bpm curve.
export function angleToBpm(
  rawAngleDeg: number,
  anchors: readonly TickAnchor[],
  startAngle: number,
  endAngle: number,
): number {
  let a = rawAngleDeg;
  while (a < startAngle - 1e-6) a += 360;
  if (a > endAngle) {
    const distToEnd = a - endAngle;
    const distToStartWrapped = startAngle + 360 - a;
    a = distToEnd < distToStartWrapped ? endAngle : startAngle;
  }
  if (a <= anchors[0].angle) return anchors[0].bpm;
  for (let i = 0; i < anchors.length - 1; i++) {
    const p = anchors[i];
    const q = anchors[i + 1];
    if (a >= p.angle && a <= q.angle) {
      const t = (a - p.angle) / (q.angle - p.angle);
      return p.bpm + t * (q.bpm - p.bpm);
    }
  }
  return anchors[anchors.length - 1].bpm;
}

// Nearest MM tick BY ANGLE (touch proximity), not by raw BPM difference --
// these diverge once tick spacing is non-linear.
export function nearestTickByAngle(rawAngleDeg: number, anchors: readonly TickAnchor[], startAngle: number): number {
  let a = rawAngleDeg;
  while (a < startAngle - 1e-6) a += 360;
  let best = anchors[0];
  let bestDist = Infinity;
  for (const anc of anchors) {
    const d = Math.abs(a - anc.angle);
    if (d < bestDist) {
      bestDist = d;
      best = anc;
    }
  }
  return best.bpm;
}

// Monochromatic gradient: how much of --accent to mix into --bg at a given
// BPM, pale/near-background at MIN_BPM ramping to full accent at MAX_BPM.
export function gradientMixPercentForBpm(bpm: number): number {
  const frac = Math.min(1, Math.max(0, (bpm - MIN_BPM) / (MAX_BPM - MIN_BPM)));
  return 8 + frac * 92;
}
