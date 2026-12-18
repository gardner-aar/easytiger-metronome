import { useSyncExternalStore } from 'react';

// The Karaoke Grid debug view (2026-12-17): the Debug Overlay's Karaoke page
// switches it on (it stays on with the overlay closed, like the BPM Gesture
// Overlay), and KaraokeAnimation.tsx then draws its invisible layout grid
// over the animation -- the ball's row, each line of cells, the reflection
// rows, the margins -- with the numbers behind it. The animation publishes its
// latest layout here either way, for the page's readout. Saved in
// localStorage only: a developer tool, not an app setting.

const KEY = 'easytiger.karaokeGridDebug';
const COLORS_KEY = 'easytiger.karaokeColorsTrial';

// The colour look test (2026-12-17, temporary): which way Karaoke colors its
// words, picked on the Debug Overlay's Karaoke page to compare on a device;
// the losers are removed once one is chosen (KaraokeAnimation.css).
//   now  each beat its own hue (--anim-beat-1..4), ink outlines
//   A    stopped: face fill + accent outline; sung: beat groups alternate the
//        downbeat and lit-beat colors
//   B    stopped: as A; sung: the lit-beat color, alternating with a deeper
//        (Light) / lighter (Dark) shade of it
//   C    stopped: groups alternate accent and ink outlines; sung: as A
//   D    stopped: ink outline; sung: groups alternate accent and lit-beat
export type KaraokeColors = 'now' | 'A' | 'B' | 'C' | 'D';
export const KARAOKE_COLOR_OPTIONS: readonly KaraokeColors[] = ['now', 'A', 'B', 'C', 'D'];

export interface KaraokeLayoutInfo {
  pattern: string;
  areaW: number;
  areaH: number;
  availH: number; // the height the grid may use (area less PAD_Y top and bottom)
  across: number; // cells on the widest line
  lines: number;
  numEm: number; // the widest number's width, as a share of its size
  shadowReach: number; // px each cell keeps for the long shadow
  soloGap: number; // extra share of the number's size per cell with Sub off
  pxFromWidth: number; // the number size the width allows (before the cap)
  numPx: number; // the number size used
  subPx: number;
  limitedBy: 'width' | 'max size' | 'height';
  cellW: number;
  gridW: number;
  gridH: number;
  marginL: number;
  marginR: number;
  marginTop: number;
  marginBottom: number;
  hopFull: number;
  hopMin: number;
  hop: number;
  hopRoom: number; // the row above each line kept for the ball
  reflH: number; // the row under each line kept for the reflection
  between: number; // the row between lines: the larger of the two
  reflectionShown: boolean;
}

let on = (() => {
  try {
    return localStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
})();
let colors: KaraokeColors = (() => {
  try {
    const v = localStorage.getItem(COLORS_KEY) as KaraokeColors | null;
    return v && KARAOKE_COLOR_OPTIONS.includes(v) ? v : 'A';
  } catch {
    return 'A';
  }
})();
let info: KaraokeLayoutInfo | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

function subscribe(l: () => void) {
  listeners.add(l);
  return () => listeners.delete(l);
}

export function isKaraokeGridDebugOn(): boolean {
  return on;
}

export function setKaraokeGridDebug(next: boolean): void {
  on = next;
  try {
    localStorage.setItem(KEY, next ? '1' : '0');
  } catch {
    // Only a convenience: it starts off next time.
  }
  emit();
}

export function getKaraokeColors(): KaraokeColors {
  return colors;
}

export function setKaraokeColors(next: KaraokeColors): void {
  colors = next;
  try {
    localStorage.setItem(COLORS_KEY, next);
  } catch {
    // Only a convenience.
  }
  emit();
}

export function useKaraokeColors(): KaraokeColors {
  return useSyncExternalStore(subscribe, () => colors);
}

export function publishKaraokeLayout(next: KaraokeLayoutInfo): void {
  info = next;
  emit();
}

export function subscribeKaraokeDebug(l: () => void): () => void {
  return subscribe(l);
}

export function useKaraokeGridDebug(): boolean {
  return useSyncExternalStore(subscribe, () => on);
}

export function useKaraokeLayoutInfo(): KaraokeLayoutInfo | null {
  return useSyncExternalStore(subscribe, () => info);
}

// The readout, as lines of text (the page and the on-screen panel share it).
export function describeKaraokeLayout(i: KaraokeLayoutInfo): string[] {
  const r = (x: number) => Math.round(x * 10) / 10;
  const limit =
    i.limitedBy === 'width'
      ? 'width (cells fill the area across)'
      : i.limitedBy === 'max size'
        ? 'max size (100px number)'
        : 'height (text shrank to fit; margins grow)';
  return [
    `pattern ${i.pattern}`,
    `area ${r(i.areaW)} x ${r(i.areaH)}  (usable height ${r(i.availH)})`,
    `text size set by: ${limit}`,
    `number ${r(i.numPx)}px (width allows ${r(i.pxFromWidth)})  syllable ${r(i.subPx)}px`,
    `cell ${r(i.cellW)} = number ${r(i.numEm * i.numPx)} (${r(i.numEm)}em)${i.soloGap ? ` + gap ${r(i.soloGap * i.numPx)}` : ''} + shadow ${r(i.shadowReach)}`,
    `grid ${i.across} cells x ${i.lines} line(s) = ${r(i.gridW)} x ${r(i.gridH)}`,
    `margins L ${r(i.marginL)}  R ${r(i.marginR)}  top ${r(i.marginTop)}  bottom ${r(i.marginBottom)}`,
    `ball row ${r(i.hopRoom)}  between lines ${r(i.between)}  under last ${r(i.reflH)}`,
    `hop ${r(i.hop)} (least ${r(i.hopMin)}, full ${r(i.hopFull)})`,
    `reflection row ${r(i.reflH)} (${i.reflectionShown ? 'shown, Dark' : 'kept empty, Light'})`,
  ];
}
