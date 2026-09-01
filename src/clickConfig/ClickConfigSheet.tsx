import type { ClickSoundType } from '../audio/clickSound';
import type { CountValue, SubdivisionValue } from '../audio/scheduler';
import { SelectList } from '../components/SelectList';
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
}

export function ClickConfigSheet({ config, onChange }: ClickConfigSheetProps) {
  const countItems = COUNT_VALUES.map((value) => ({ value, label: displayCount(value) }));
  const subdivisionItems = SUBDIVISION_VALUES.map((value) => ({
    value,
    label: displaySubdivision(value, config.swing),
  }));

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
          <SelectList items={countItems} selected={config.count} onSelect={selectCount} />
        </div>
        <div className="click-config__list-col">
          <span className="click-config__list-label">Subdivision</span>
          <SelectList items={subdivisionItems} selected={config.subdivision} onSelect={selectSubdivision} />

          <div className="click-config__swing-row">
            <button
              type="button"
              className={
                config.swing ? 'click-config__swing-toggle click-config__swing-toggle--on' : 'click-config__swing-toggle'
              }
              onClick={toggleSwing}
              aria-pressed={config.swing}
            >
              <span className="click-config__swing-label">Swing</span>
              <span className="click-config__swing-pill">
                <span className="click-config__swing-knob" />
              </span>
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
