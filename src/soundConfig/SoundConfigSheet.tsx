import type { MetronomeScheduler, SoundMode } from '../audio/scheduler';
import type { DrumGrooveKey } from '../audio/drumGrooves';
import { ClickConfigSheet } from '../clickConfig/ClickConfigSheet';
import type { ClickConfig } from '../clickConfig/types';
import { DrumsConfigSheet } from '../drumsConfig/DrumsConfigSheet';
import './SoundConfigSheet.css';

interface SoundConfigSheetProps {
  soundMode: SoundMode;
  onSoundModeChange: (mode: SoundMode) => void;
  clickConfig: ClickConfig;
  onClickConfigChange: (config: ClickConfig) => void;
  drumGrooveKey: DrumGrooveKey;
  onDrumGrooveChange: (key: DrumGrooveKey) => void;
  isPlaying: boolean;
  getScheduler: () => MetronomeScheduler;
}

// Shared shell for both Config Sheets per docs/Features.md: the mode
// selector at the top is the same control regardless of which sheet you
// opened it from, and switching it changes the app's actual sound mode
// immediately (not just which tab's content is showing).
export function SoundConfigSheet({
  soundMode,
  onSoundModeChange,
  clickConfig,
  onClickConfigChange,
  drumGrooveKey,
  onDrumGrooveChange,
  isPlaying,
  getScheduler,
}: SoundConfigSheetProps) {
  return (
    <div className="sound-config">
      <div className="sound-config__mode-selector">
        <button
          type="button"
          className={
            soundMode === 'click' ? 'sound-config__mode-btn sound-config__mode-btn--active' : 'sound-config__mode-btn'
          }
          onClick={() => onSoundModeChange('click')}
        >
          Click
        </button>
        <button
          type="button"
          className={
            soundMode === 'drums' ? 'sound-config__mode-btn sound-config__mode-btn--active' : 'sound-config__mode-btn'
          }
          onClick={() => onSoundModeChange('drums')}
        >
          Drums
        </button>
      </div>

      {soundMode === 'click' ? (
        <ClickConfigSheet
          config={clickConfig}
          onChange={onClickConfigChange}
          isPlaying={isPlaying}
          getScheduler={getScheduler}
        />
      ) : (
        <DrumsConfigSheet grooveKey={drumGrooveKey} onChange={onDrumGrooveChange} />
      )}
    </div>
  );
}
