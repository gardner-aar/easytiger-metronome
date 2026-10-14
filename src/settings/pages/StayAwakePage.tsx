import { CheckIcon } from '../../components/icons';
import { STAY_AWAKE_OPTIONS, type StayAwakeMinutes } from '../../pwa/screenWakeLock';
import { SettingsPageShell } from '../settingsParts';
import type { PageProps } from './types';

interface StayAwakePageProps extends PageProps {
  stayAwakeMinutes: StayAwakeMinutes;
  onStayAwakeMinutesChange: (minutes: StayAwakeMinutes) => void;
}

export function StayAwakePage({
  headerSlot,
  onBack,
  onDone,
  stayAwakeMinutes,
  onStayAwakeMinutesChange,
}: StayAwakePageProps) {
  return (
    <SettingsPageShell title="Stay Awake After Stop" onBack={onBack} onDone={onDone} headerSlot={headerSlot}>
      <ul className="settings-list">
        {STAY_AWAKE_OPTIONS.map(({ minutes, label }) => (
          <li key={minutes}>
            <button type="button" className="settings-row" onClick={() => onStayAwakeMinutesChange(minutes)}>
              <span>{label}</span>
              {stayAwakeMinutes === minutes && <CheckIcon className="settings-row__check" />}
            </button>
          </li>
        ))}
      </ul>
      <p className="settings-hint">
        The screen stays on while the metronome plays. After Stop it stays on this long, then your phone's own
        Auto-Lock (iPhone) or Screen timeout (Android) takes over. Phone Setting hands it back right at Stop.
      </p>
    </SettingsPageShell>
  );
}
