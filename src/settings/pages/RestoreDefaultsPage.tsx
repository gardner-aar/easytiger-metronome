import { SettingsPageShell } from '../settingsParts';
import { useExpiringStatus } from '../useExpiringStatus';
import { STATUS_DURATION_MS, type PageProps } from './types';

export function RestoreDefaultsPage({
  headerSlot,
  onBack,
  onDone,
  onRestoreAdvancedDefaults,
}: PageProps & { onRestoreAdvancedDefaults: () => void }) {
  const [restored, setRestored] = useExpiringStatus(false, STATUS_DURATION_MS);
  return (
    <SettingsPageShell title="Restore Defaults" advanced onBack={onBack} onDone={onDone} headerSlot={headerSlot}>
      <p className="settings-hint">
        Resets every Advanced setting to its default: the dial's touch radii, Tap Tempo's EMA Alpha, the Bounce
        animation's spacing, the click levels, Darken and the debug switches. Your BPM, volume, Sound and Visual
        choices, Keyboard Shortcuts, Theme and Color aren't changed.
      </p>
      <div className="settings-restore">
        <button
          type="button"
          className="settings-restore__btn"
          onClick={() => {
            onRestoreAdvancedDefaults();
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
