import { MAX_BPM, MIN_BPM, MM_TICKS } from './constants';

// Settings > Advanced > "BPM Subticks (76-240)" -- extra, always-unlabeled
// tick marks at every other BPM value across this range, layered in among
// the existing MM ticks for finer visual granularity when the toggle is on.
// A value that already coincides with an MM tick (76, 80, 84, ...) is
// skipped so a spot never ends up with two overlapping tick marks.
export const SUBTICK_MIN_BPM = 76;
export const SUBTICK_STEP = 2;

const MM_TICK_SET = new Set(MM_TICKS);

export const SUBTICK_BPMS: readonly number[] = (() => {
  const result: number[] = [];
  for (let bpm = SUBTICK_MIN_BPM; bpm <= MAX_BPM; bpm += SUBTICK_STEP) {
    if (!MM_TICK_SET.has(bpm)) result.push(bpm);
  }
  return result;
})();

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

// Settings > Advanced > "MM Labels (Inner)" -- chooses which MM ticks get a
// text label: 40 and 240 (anchors[0] and anchors[last]) always do, plus
// innerCount more picked so the *visual* (angle) spacing across all of them
// is as even as possible. Takes the dial's current anchors (not just
// MM_TICKS) so the picks track wherever dialTickSpacing has actually placed
// each tick, not their raw BPM value -- two ticks a teacher sees positioned
// close together on the ring should get their labels chosen accordingly.
// A target angle can round to the same nearest tick as a neighboring target
// (ticks are far sparser than 20+ inner labels could ask for); the Set
// naturally dedupes, so the result may come back smaller than innerCount + 2.
export function chooseLabeledTicks(anchors: readonly TickAnchor[], innerCount: number): ReadonlySet<number> {
  const total = innerCount + 2;
  const chosen = new Set<number>();
  const startAngle = anchors[0].angle;
  const endAngle = anchors[anchors.length - 1].angle;
  for (let i = 0; i < total; i++) {
    const frac = total === 1 ? 0 : i / (total - 1);
    const targetAngle = startAngle + frac * (endAngle - startAngle);
    let best = anchors[0];
    let bestDist = Infinity;
    for (const a of anchors) {
      const d = Math.abs(a.angle - targetAngle);
      if (d < bestDist) {
        bestDist = d;
        best = a;
      }
    }
    chosen.add(best.bpm);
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
