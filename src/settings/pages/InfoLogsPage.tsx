import { clearLogBuffer, formatLogBufferForExport } from '../../debug/log';
import { useLogBuffer } from '../../mainScreen/useLogBuffer';
import { SettingsPageShell } from '../settingsParts';
import { useExpiringStatus } from '../useExpiringStatus';
import { STATUS_DURATION_MS, type PageProps } from './types';

// Named "Info Logs" (not "Debug Logs") because it only ever shows info/error
// entries -- debug-level tracing is console-only, never captured here (see
// src/debug/log.ts).
export function InfoLogsPage({ headerSlot, onBack, onDone }: PageProps) {
  // Polls only while this page is mounted -- the same enabled-gated pattern
  // as useQueueLog.ts's Queue Debug Overlay.
  const logEntries = useLogBuffer(true);
  const [copyStatus, setCopyStatus] = useExpiringStatus<'idle' | 'copied' | 'error'>('idle', STATUS_DURATION_MS);

  async function handleCopyLogs() {
    try {
      await navigator.clipboard.writeText(formatLogBufferForExport());
      setCopyStatus('copied');
    } catch {
      // Clipboard API can fail (permissions, insecure context) -- the
      // read-only textarea itself is still manually selectable/copyable,
      // so this isn't a dead end, just a worse one.
      setCopyStatus('error');
    }
  }

  return (
    <SettingsPageShell title="Info Logs" advanced onBack={onBack} onDone={onDone} headerSlot={headerSlot}>
      <p className="settings-info-logs__hint">
        Captures meaningful app events automatically, even with Console Debug Logging off. Copy and paste into an
        email or message when reporting a problem.
      </p>
      <textarea
        readOnly
        className="settings-info-logs__textarea"
        value={logEntries.length > 0 ? formatLogBufferForExport() : 'No log entries captured yet.'}
        aria-label="Captured info log entries"
      />
      <div className="settings-info-logs__actions">
        <button type="button" className="settings-restore__btn" onClick={handleCopyLogs}>
          Copy to Clipboard
        </button>
        <button type="button" className="settings-restore__btn" onClick={clearLogBuffer}>
          Clear Logs
        </button>
      </div>
      {copyStatus === 'copied' && <span className="settings-restore__status">Copied to clipboard</span>}
      {copyStatus === 'error' && (
        <span className="settings-restore__status">Couldn't copy -- select the text above manually</span>
      )}
    </SettingsPageShell>
  );
}
