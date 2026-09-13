import type { ClickSoundType } from '../audio/clickSound';
import type { CountValue, PendingTransition, SubdivisionValue } from '../audio/scheduler';
import { SelectList } from '../components/SelectList';
import { QueuedBadge } from '../components/QueuedBadge';
import '../components/pendingPulse.css';
import type { ClickConfig } from './types';
import './ClickConfigSheet.css';

const SOUND_TYPES: readonly { key: ClickSoundType; label: string }[] = [
  { key: 'mellow', label: 'Mellow' },
  { key: 'normal', label: 'Normal' },
  { key: 'bright', label: 'Bright' },
];

const COUNT_VALUES: readonly CountValue[] = [null, 2, 3, 4];
const SUBDIVISION_VALUES: readonly SubdivisionValue[] = [null, 2, 3, 4];

function displayCount(value: CountValue): string {
  return value === null ? '-' : String(value);
}

function displaySubdivision(value: SubdivisionValue, swing: boolean): string {
  const swung = swing && (value === 2 || value === 4);
  return `@${value === null ? '-' : value}${swung ? 's' : ''}`;
}

interface ClickConfigSheetProps {
  config: ClickConfig;
  onChange: (config: ClickConfig) => void;
  // The scheduler's current queued change, if any -- see
  // usePendingTransition.ts. Only relevant here while it targets Click mode;
  // a pending Mode/Groove switch to Drums leaves this sheet's own fields
  // alone (see pendingClick below).
  pending: PendingTransition | null;
}

export function ClickConfigSheet({ config, onChange, pending }: ClickConfigSheetProps) {
  const countItems = COUNT_VALUES.map((value) => ({ value, label: displayCount(value) }));
  const subdivisionItems = SUBDIVISION_VALUES.map((value) => ({
    value,
    label: displaySubdivision(value, config.swing),
  }));

  // Only meaningful once `to.soundMode` is actually 'click' -- while a
  // pending change is switching TO Drums, `to.pattern` still just carries
  // whatever Click pattern was last active, which isn't something the user
  // is waiting on here.
  const pendingClick = pending && pending.to.soundMode === 'click' ? pending : null;
  const pendingCount =
    pendingClick && pendingClick.from.pattern.count !== pendingClick.to.pattern.count
      ? pendingClick.to.pattern.count
      : undefined;
  const pendingSubdivision =
    pendingClick && pendingClick.from.pattern.subdivision !== pendingClick.to.pattern.subdivision
      ? pendingClick.to.pattern.subdivision
      : undefined;
  const isSwingPending = pendingClick ? pendingClick.from.pattern.swing !== pendingClick.to.pattern.swing : false;

  function selectCount(count: CountValue) {
    onChange({ ...config, count });
  }

  function selectSubdivision(subdivision: SubdivisionValue) {
    onChange({ ...config, subdivision });
  }

  function toggleSwing() {
    onChange({ ...config, swing: !config.swing });
  }

  function selectSound(soundType: ClickSoundType) {
    onChange({ ...config, soundType });
  }

  return (
    <div className="click-config">
      <div className="click-config__lists">
        <div className="click-config__list-col">
          <span className="click-config__list-label">Count</span>
          <SelectList items={countItems} selected={config.count} onSelect={selectCount} pendingValue={pendingCount} />
        </div>
        <div className="click-config__list-col">
          <span className="click-config__list-label">Subdivision</span>
          <SelectList
            items={subdivisionItems}
            selected={config.subdivision}
            onSelect={selectSubdivision}
            pendingValue={pendingSubdivision}
          />

          <div className="click-config__swing-row">
            <button
              type="button"
              className={
                (config.swing
                  ? 'click-config__swing-toggle click-config__swing-toggle--on'
                  : 'click-config__swing-toggle') + (isSwingPending ? ' pending-pulse' : '')
              }
              onClick={toggleSwing}
              aria-pressed={config.swing}
            >
              <span className="click-config__swing-label">Swing</span>
              <span className="click-config__swing-pill">
                <span className="click-config__swing-knob" />
              </span>
              <QueuedBadge active={isSwingPending} />
            </button>
          </div>
        </div>
      </div>

      <div className="click-config__sounds">
        <span className="click-config__sounds-label">Click Sound</span>
        <div className="click-config__sounds-row">
          {SOUND_TYPES.map(({ key, label }) => (
            <button
              key={key}
              type="button"
              className={
                config.soundType === key
                  ? 'click-config__sound-pill click-config__sound-pill--active'
                  : 'click-config__sound-pill'
              }
              onClick={() => selectSound(key)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>
    </div>
  );
}
