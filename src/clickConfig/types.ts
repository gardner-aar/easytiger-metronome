import { DEFAULT_CLICK_KIT, type ClickKitKey } from '../audio/clickKits';
import type { CountValue, SubdivisionValue } from '../audio/scheduler';

export interface ClickConfig {
  count: CountValue;
  subdivision: SubdivisionValue;
  swing: boolean;
  // The user-facing "Click Sound" (Settings > Click Sound).
  clickKit: ClickKitKey;
}

export const DEFAULT_CLICK_CONFIG: ClickConfig = {
  count: null,
  subdivision: null,
  swing: false,
  clickKit: DEFAULT_CLICK_KIT,
};

export interface CountSubPattern {
  count: CountValue;
  subdivision: SubdivisionValue;
  swing: boolean;
}

// "Count 4 | Sub 2S": the Sound pill's label (pillLabels.ts) and Queue
// Debug's rows. Both always shown, "off" when off; swing as the Sound sheet's
// chips write it. ("4@2s" until 2026-10-11, "Sub 2s" until 2026-10-12.)
export function formatCountSub(pattern: CountSubPattern): string {
  return formatCountSubParts(pattern).join(' | ');
}

// ["Count 4", "Sub 2S"]: the two halves, which the Sound pill stacks in
// phone landscape.
export function formatCountSubParts(pattern: CountSubPattern): [string, string] {
  const swung = pattern.swing && (pattern.subdivision === 2 || pattern.subdivision === 4);
  const sub = pattern.subdivision === null ? 'off' : `${pattern.subdivision}${swung ? 'S' : ''}`;
  return [`Count ${pattern.count ?? 'off'}`, `Sub ${sub}`];
}
