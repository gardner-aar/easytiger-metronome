export const MIN_BPM = 40;
export const MAX_BPM = 240;

// Maelzel's Metronome values, extended from 208 to 240 in steps of 8 per
// docs/Features.md. Used for dial tick marks, and as the target for the
// +/- steppers' long-press skip (stepping and tap tempo otherwise use any
// integer in range).
export const MM_TICKS: readonly number[] = [
  40, 42, 44, 46, 48, 50, 52, 54, 56, 58, 60, 63, 66, 69, 72, 76, 80, 84, 88,
  92, 96, 100, 104, 108, 112, 116, 120, 126, 132, 138, 144, 152, 160, 168,
  176, 184, 192, 200, 208, 216, 224, 232, 240,
];

export function clampBpm(bpm: number): number {
  return Math.min(MAX_BPM, Math.max(MIN_BPM, Math.round(bpm)));
}

// Nearest MM tick strictly above (direction=1) or below (direction=-1) a
// given BPM -- not "nearest by distance": from a non-MM value like 121,
// direction=1 must land on 126 (the next one up), never round back down to
// 120. Used by the +/- steppers' long-press skip.
export function adjacentMMTick(bpm: number, direction: 1 | -1): number {
  if (direction === 1) {
    return MM_TICKS.find((t) => t > bpm) ?? MAX_BPM;
  }
  for (let i = MM_TICKS.length - 1; i >= 0; i--) {
    if (MM_TICKS[i] < bpm) return MM_TICKS[i];
  }
  return MIN_BPM;
}
