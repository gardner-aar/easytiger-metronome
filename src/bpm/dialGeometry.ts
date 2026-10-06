import { MAX_BPM, MIN_BPM, MM_TICKS } from './constants';

// BPM subticks -- extra, always-unlabeled tick marks at every other BPM
// value across this range, layered in among the existing MM ticks for finer
// visual granularity. Always drawn (was a Settings > Advanced toggle).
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
// 0.66 puts 112 at the top of the dial (2026-09-25). Locked 2026-10-06 (was
// Settings > Advanced > BPM Dial > Dial Tick Spacing).
export const DIAL_TICK_SPACING = 0.66;

export function buildTickAnchors(startAngle: number, sweep: number, spacing: number): TickAnchor[] {
  const n = MM_TICKS.length;
  return MM_TICKS.map((bpm, i) => {
    const angleByBpm = startAngle + ((bpm - MIN_BPM) / (MAX_BPM - MIN_BPM)) * sweep;
    const angleByIndex = startAngle + (i / (n - 1)) * sweep;
    return { bpm, angle: angleByBpm * (1 - spacing) + angleByIndex * spacing };
  });
}

// Which MM ticks get a text label -- every 3rd value in MM_TICKS' own list
// order, starting at 40 (so 40, 46, 52, 58, 69, 76, ...). Hardcoded per
// product direction after manual on-device readability testing of the
// tunable slider this replaced; 43 MM_TICKS - 1 is divisible by 3, so this
// lands on 240 too without needing to special-case the top endpoint.
export const LABELED_MM_TICKS: ReadonlySet<number> = new Set(MM_TICKS.filter((_, i) => i % 3 === 0));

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
