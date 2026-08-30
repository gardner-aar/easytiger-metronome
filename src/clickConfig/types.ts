import type { ClickSoundType } from '../audio/clickSound';
import type { CountValue, SubdivisionValue } from '../audio/scheduler';

export interface ClickConfig {
  count: CountValue;
  subdivision: SubdivisionValue;
  swing: boolean;
  soundType: ClickSoundType;
}

export const DEFAULT_CLICK_CONFIG: ClickConfig = {
  count: null,
  subdivision: null,
  swing: false,
  soundType: 'normal',
};

export function formatClickSummary(config: ClickConfig): string {
  if (config.count === null && config.subdivision === null) return 'Click';
  const countLabel = config.count ?? '-';
  const subLabel = config.subdivision ?? '-';
  const swingSuffix = config.swing && (config.subdivision === 2 || config.subdivision === 4) ? 's' : '';
  return `Click - ${countLabel}@${subLabel}${swingSuffix}`;
}
