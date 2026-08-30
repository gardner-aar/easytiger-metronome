import { useState } from 'react';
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

// "Click" is the only functional tab today — Drums Config Sheet is a
// separate upcoming task, so selecting it here just shows a placeholder
// and doesn't touch the app's actual sound mode.
export function ClickConfigSheet({ config, onChange }: ClickConfigSheetProps) {
  const [modeTab, setModeTab] = useState<'click' | 'drums'>('click');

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
      <div className="click-config__mode-selector">
        <button
          type="button"
          className={modeTab === 'click' ? 'click-config__mode-btn click-config__mode-btn--active' : 'click-config__mode-btn'}
          onClick={() => setModeTab('click')}
        >
          Click
        </button>
        <button
          type="button"
          className={modeTab === 'drums' ? 'click-config__mode-btn click-config__mode-btn--active' : 'click-config__mode-btn'}
          onClick={() => setModeTab('drums')}
        >
          Drums
        </button>
      </div>

      {modeTab === 'drums' ? (
        <p className="click-config__drums-placeholder">Drums mode is coming soon.</p>
      ) : (
        <>
          <div className="click-config__swing-row">
            <span className="click-config__swing-label">
              Swing{!swingAllowed && ' (only for @2 / @4)'}
            </span>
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
        </>
      )}
    </div>
  );
}
