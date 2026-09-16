import type { ClickSoundType } from '../audio/clickSound';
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
// no "@3s"/"@-s" entries.
export const SUBDIVISION_OPTIONS: readonly SubdivisionOption[] = [
  { subdivision: null, swing: false, label: '@-' },
  { subdivision: 2, swing: false, label: '@2' },
  { subdivision: 2, swing: true, label: '@2 Swing' },
  { subdivision: 3, swing: false, label: '@3' },
  { subdivision: 4, swing: false, label: '@4' },
  { subdivision: 4, swing: true, label: '@4 Swing' },
];

export function subdivisionLabel(subdivision: SubdivisionValue, swing: boolean): string {
  const swung = swing && (subdivision === 2 || subdivision === 4);
  return `@${subdivision === null ? '-' : subdivision}${swung ? ' Swing' : ''}`;
}

export const CLICK_SOUND_TYPES: readonly { key: ClickSoundType; label: string }[] = [
  { key: 'mellow', label: 'Mellow' },
  { key: 'normal', label: 'Normal' },
  { key: 'bright', label: 'Bright' },
];
