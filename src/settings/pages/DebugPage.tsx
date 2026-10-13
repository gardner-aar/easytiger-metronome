import { LookToggle, NavRow, SettingsPageShell } from '../settingsParts';
import { useExpiringStatus } from '../useExpiringStatus';
import { STATUS_DURATION_MS, type PageProps, type SettingsPage } from './types';

interface DebugPageProps extends PageProps {
  onOpen: (page: SettingsPage) => void;
  dialDebugOverlay: boolean;
  onDialDebugOverlayChange: (on: boolean) => void;
  queueDebugOverlay: boolean;
  onQueueDebugOverlayChange: (on: boolean) => void;
  volumeDebugOverlay: boolean;
  onVolumeDebugOverlayChange: (on: boolean) => void;
  // Console Debug Logging (src/debug/log.ts): live console output for
  // debug/info logs. Info/error entries are captured for Info Logs either way.
  consoleLoggingEnabled: boolean;
  onConsoleLoggingEnabledChange: (on: boolean) => void;
  // Brings the one-time tips back (their shown-counts to 0) without touching
  // any other setting.
  onRestoreTipCounters: () => void;
}

export function DebugPage({
  headerSlot,
  onBack,
  onDone,
  onOpen,
  dialDebugOverlay,
  onDialDebugOverlayChange,
  queueDebugOverlay,
  onQueueDebugOverlayChange,
  volumeDebugOverlay,
  onVolumeDebugOverlayChange,
  consoleLoggingEnabled,
  onConsoleLoggingEnabledChange,
  onRestoreTipCounters,
}: DebugPageProps) {
  const [tipsRestored, setTipsRestored] = useExpiringStatus(false, STATUS_DURATION_MS);
  return (
    <SettingsPageShell title="Debug" advanced onBack={onBack} onDone={onDone} headerSlot={headerSlot}>
      <LookToggle label="Debug Drag Overlay" on={dialDebugOverlay} onChange={onDialDebugOverlayChange} />
      <LookToggle label="Queue Debug Overlay" on={queueDebugOverlay} onChange={onQueueDebugOverlayChange} />
      <LookToggle label="Volume Debug Overlay" on={volumeDebugOverlay} onChange={onVolumeDebugOverlayChange} />
      <p className="settings-hint">
        Lists the volume slider&rsquo;s touch and pointer events at the top of the screen as they happen: timing,
        position along the slider, the value set, and why a double-tap did or didn&rsquo;t count.
      </p>
      <LookToggle label="Console Debug Logging" on={consoleLoggingEnabled} onChange={onConsoleLoggingEnabledChange} />

      <div className="settings-restore">
        <button
          type="button"
          className="settings-restore__btn"
          onClick={() => {
            onRestoreTipCounters();
            setTipsRestored(true);
          }}
        >
          Restore Tip Counters
        </button>
        {tipsRestored && <span className="settings-restore__status">Tips will show again</span>}
      </div>
      <p className="settings-hint">
        Shows the one-time tips again -- "Double-tap snaps to MM", "Double-tap MM snap On", the animation tap's
        "Started"/"Stopped" and the phone browser's install banner -- without changing any other setting.
      </p>

      <ul className="settings-list">
        <NavRow label="Info Logs" onClick={() => onOpen('infoLogs')} />
        {/* One page down from here (not a button on this page) so it can't
            be hit by accident while poking at the debug toggles above. */}
        <NavRow label="Restore Defaults" onClick={() => onOpen('restoreDefaults')} />
      </ul>
    </SettingsPageShell>
  );
}
