import { CLICK_KIT_KEYS, CLICK_KITS, type ClickKitKey } from '../audio/clickKits';
import type { CountValue, SubdivisionValue } from '../audio/scheduler';

export const COUNT_VALUES: readonly CountValue[] = [null, 2, 3, 4];

export function displayCount(value: CountValue): string {
  return value === null ? '-' : String(value);
}

export interface SubdivisionOption {
  subdivision: SubdivisionValue;
  swing: boolean;
  label: string;
}

// Swing only ever applies to an even subdivision (2 or 4) -- see
// formatCountSub in ./types.ts, which this mirrors -- so the merged list has
// no "3S"/"off S" entries. The labels are the Sound sheet's keys and the S
// shortcut's cycle, written like the Sound pill's Sub ("off", "2S"); the
// sheet's chips show "–" for off. ("@2s" until 2026-10-11, "2s" until
// 2026-10-12.)
export const SUBDIVISION_OPTIONS: readonly SubdivisionOption[] = [
  { subdivision: null, swing: false, label: 'off' },
  { subdivision: 2, swing: false, label: '2' },
  { subdivision: 2, swing: true, label: '2S' },
  { subdivision: 3, swing: false, label: '3' },
  { subdivision: 4, swing: false, label: '4' },
  { subdivision: 4, swing: true, label: '4S' },
];

export function subdivisionLabel(subdivision: SubdivisionValue, swing: boolean): string {
  const swung = swing && (subdivision === 2 || subdivision === 4);
  return `${subdivision === null ? 'off' : subdivision}${swung ? 'S' : ''}`;
}

// Settings > Click Sound's picker rows, in CLICK_KIT_KEYS order.
export const CLICK_KIT_OPTIONS: readonly { key: ClickKitKey; label: string }[] = CLICK_KIT_KEYS.map((key) => ({
  key,
  label: CLICK_KITS[key].label,
}));
