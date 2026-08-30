import type { ClickSoundType } from '../audio/clickSound';
import type { CountValue, SubdivisionValue } from '../audio/scheduler';
import { CountSubdivisionGrid } from './CountSubdivisionGrid';
import type { ClickConfig } from './types';
import './ClickConfigSheet.css';

const SOUND_TYPES: readonly { key: ClickSoundType; label: string }[] = [
  { key: 'mellow', label: 'Mellow' },
  { key: 'normal', label: 'Normal' },
  { key: 'bright', label: 'Bright' },
];

interface ClickConfigSheetProps {
  config: ClickConfig;
  onChange: (config: ClickConfig) => void;
}

export function ClickConfigSheet({ config, onChange }: ClickConfigSheetProps) {
  const swingAllowed = config.subdivision === 2 || config.subdivision === 4;

  function selectCountSubdivision(count: CountValue, subdivision: SubdivisionValue) {
    const nextSwingAllowed = subdivision === 2 || subdivision === 4;
    onChange({ ...config, count, subdivision, swing: config.swing && nextSwingAllowed });
  }

  function toggleSwing() {
    if (!swingAllowed) return;
    onChange({ ...config, swing: !config.swing });
  }

  function selectSound(soundType: ClickSoundType) {
    onChange({ ...config, soundType });
  }

  return (
    <div className="click-config">
      <div className="click-config__swing-row">
        <span className="click-config__swing-label">Swing{!swingAllowed && ' (only for @2 / @4)'}</span>
        <button
          type="button"
          className={config.swing ? 'click-config__swing-pill click-config__swing-pill--on' : 'click-config__swing-pill'}
          onClick={toggleSwing}
          disabled={!swingAllowed}
          aria-pressed={config.swing}
          aria-label="Toggle swing"
        >
          <span className="click-config__swing-knob" />
        </button>
      </div>

      <CountSubdivisionGrid
        count={config.count}
        subdivision={config.subdivision}
        swing={config.swing}
        onSelect={selectCountSubdivision}
      />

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
