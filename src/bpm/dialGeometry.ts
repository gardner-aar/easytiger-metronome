import { MAX_BPM, MIN_BPM, MM_TICKS } from './constants';

// How many MM ticks get a text label -- independent of how many ticks exist
// on the dial (MM_TICKS.length), which is much denser.
export const NUM_MM_LABELS = 10;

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

// Settings > Advanced > "MM Label Override" -- parses the free-text field
// into the MM ticks it names, for chooseLabeledTicks' caller to use instead
// of the spacing-based selection above when the result is non-empty. CSV,
// with whitespace ignored entirely (not treated as a delimiter of its own)
// and any entry that isn't a valid MM value silently dropped rather than
// erroring the whole field.
export function parseMmLabelOverride(raw: string): number[] {
  const stripped = raw.replace(/\s+/g, '');
  if (!stripped) return [];
  return stripped
    .split(',')
    .filter((s) => s.length > 0)
    .map(Number)
    .filter((n) => MM_TICKS.includes(n));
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
