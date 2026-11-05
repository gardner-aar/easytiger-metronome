import { SettingsPageShell } from '../settingsParts';
import { useExpiringStatus } from '../useExpiringStatus';
import { STATUS_DURATION_MS, type PageProps } from './types';

export function RestoreDefaultsPage({
  headerSlot,
  onBack,
  onDone,
  onRestoreDefaults,
}: PageProps & { onRestoreDefaults: () => void }) {
  const [restored, setRestored] = useExpiringStatus(false, STATUS_DURATION_MS);
  return (
    <SettingsPageShell title="Restore Defaults" advanced onBack={onBack} onDone={onDone} headerSlot={headerSlot}>
      <p className="settings-hint">
        Resets everything to how it was the first time EasyTiger opened: BPM, volume, the Sound and Visual choices,
        Theme, Colors, Keyboard Shortcuts, Stay Awake and everything in Advanced.
      </p>
      <div className="settings-restore">
        <button
          type="button"
          className="settings-restore__btn"
          onClick={() => {
            onRestoreDefaults();
            setRestored(true);
          }}
        >
          Restore Defaults
        </button>
        {restored && <span className="settings-restore__status">Restored to defaults</span>}
      </div>
    </SettingsPageShell>
  );
}
