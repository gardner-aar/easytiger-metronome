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

// Just the "COUNT@SUB" part (e.g. "4@2s"), reused by the queue toast
// (docs/spec-transitions.md) so its PREV/NEXT labels match the config
// sheet's own format exactly, without formatClickSummary's "Click - "
// prefix or its null-pattern short-circuit.
export function formatCountSub(pattern: CountSubPattern): string {
  const countLabel = pattern.count ?? '-';
  const subLabel = pattern.subdivision ?? '-';
  const swingSuffix = pattern.swing && (pattern.subdivision === 2 || pattern.subdivision === 4) ? 's' : '';
  return `${countLabel}@${subLabel}${swingSuffix}`;
}

export function formatClickSummary(config: ClickConfig): string {
  if (config.count === null && config.subdivision === null) return 'Click';
  return `Click - ${formatCountSub(config)}`;
}
