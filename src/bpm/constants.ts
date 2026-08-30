export const MIN_BPM = 40;
export const MAX_BPM = 240;

// Maelzel's Metronome values, extended from 208 to 240 in steps of 8 per
// docs/Features.md. Used for dial tick marks and as the snap target when
// tapping the dial ring (not for dragging, stepping, or tap tempo — those
// use any integer in range).
export const MM_TICKS: readonly number[] = [
  40, 42, 44, 46, 48, 50, 52, 54, 56, 58, 60, 63, 66, 69, 72, 76, 80, 84, 88,
  92, 96, 100, 104, 108, 112, 116, 120, 126, 132, 138, 144, 152, 160, 168,
  176, 184, 192, 200, 208, 216, 224, 232, 240,
];

export const MAJOR_TICKS: ReadonlySet<number> = new Set([
  40, 60, 80, 100, 120, 144, 160, 184, 208, 240,
]);

export function clampBpm(bpm: number): number {
  return Math.min(MAX_BPM, Math.max(MIN_BPM, Math.round(bpm)));
}

export function nearestMM(bpm: number): number {
  return MM_TICKS.reduce((best, tick) =>
    Math.abs(tick - bpm) < Math.abs(best - bpm) ? tick : best,
  );
}
