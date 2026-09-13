import type { PendingTransition, SoundMode } from '../audio/scheduler';
import type { DrumGrooveKey } from '../audio/drumGrooves';
import { ClickConfigSheet } from '../clickConfig/ClickConfigSheet';
import type { ClickConfig } from '../clickConfig/types';
import { DrumsConfigSheet } from '../drumsConfig/DrumsConfigSheet';
import { QueuedBadge } from '../components/QueuedBadge';
import '../components/pendingPulse.css';
import './SoundConfigSheet.css';

interface SoundConfigSheetProps {
  soundMode: SoundMode;
  onSoundModeChange: (mode: SoundMode) => void;
  clickConfig: ClickConfig;
  onClickConfigChange: (config: ClickConfig) => void;
  drumGrooveKey: DrumGrooveKey;
  onDrumGrooveChange: (key: DrumGrooveKey) => void;
  // The scheduler's current queued change, if any -- passed straight through
  // to ClickConfigSheet/DrumsConfigSheet too, which each derive their own
  // relevant pending value from it. See usePendingTransition.ts.
  pending: PendingTransition | null;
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
  pending,
}: SoundConfigSheetProps) {
  // A Mode switch is only ever "pending" (queued, not yet the button that's
  // about to actually change) if it's genuinely a Mode change -- a Count/
  // Subdivision/Swing/Groove-only change also produces a `pending` entry
  // but from.soundMode === to.soundMode there, so this stays false for it.
  const pendingMode = pending && pending.from.soundMode !== pending.to.soundMode ? pending.to.soundMode : null;

  return (
    <div className="sound-config">
      <div className="sound-config__mode-selector">
        <button
          type="button"
          className={
            (soundMode === 'click' ? 'sound-config__mode-btn sound-config__mode-btn--active' : 'sound-config__mode-btn') +
            (pendingMode === 'click' ? ' pending-pulse' : '')
          }
          onClick={() => onSoundModeChange('click')}
        >
          Click
          <QueuedBadge active={pendingMode === 'click'} />
        </button>
        <button
          type="button"
          className={
            (soundMode === 'drums' ? 'sound-config__mode-btn sound-config__mode-btn--active' : 'sound-config__mode-btn') +
            (pendingMode === 'drums' ? ' pending-pulse' : '')
          }
          onClick={() => onSoundModeChange('drums')}
        >
          Drums
          <QueuedBadge active={pendingMode === 'drums'} />
        </button>
      </div>

      {/* Both panes stay mounted and stacked in the same grid cell (via CSS
          grid-area) rather than conditionally rendered -- the inactive pane
          is hidden with visibility, not display:none, so it still occupies
          layout space and the grid row's auto height always matches the
          taller of the two. Switching modes never changes the sheet's
          height, and Drums (fewer rows) always matches Click's height. */}
      <div className="sound-config__body">
        <div className="sound-config__pane" data-hidden={soundMode !== 'click'} inert={soundMode !== 'click'}>
          <ClickConfigSheet config={clickConfig} onChange={onClickConfigChange} pending={pending} />
        </div>
        <div className="sound-config__pane" data-hidden={soundMode !== 'drums'} inert={soundMode !== 'drums'}>
          <DrumsConfigSheet grooveKey={drumGrooveKey} onChange={onDrumGrooveChange} pending={pending} />
        </div>
      </div>
    </div>
  );
}
