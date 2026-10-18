import { useLayoutEffect, useRef } from 'react';
import { clearLogBuffer, formatLogBufferForExport } from '../log';
import { useLogBuffer } from '../../mainScreen/useLogBuffer';
import { LookToggle } from '../../settings/settingsParts';
import { useExpiringStatus } from '../../settings/useExpiringStatus';

const STATUS_MS = 2000;

// The file's name: when it was shared, in local time (easytiger-logs-2026-10-17-1432.txt).
function logFileName(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return `easytiger-logs-${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}-${pad(d.getHours())}${pad(d.getMinutes())}.txt`;
}

interface LogsPageProps {
  // Console Debug Logging (src/debug/log.ts): live console output for
  // debug/info logs. Info/error entries are captured here either way.
  consoleLoggingEnabled: boolean;
  onConsoleLoggingEnabledChange: (on: boolean) => void;
}

// Info Logs (Settings > Advanced > Debug > Info Logs until 2026-10-17). Only
// info/error entries -- debug-level tracing is console-only (src/debug/log.ts).
// Newest at the bottom; it follows new lines unless scrolled up.
export function LogsPage({ consoleLoggingEnabled, onConsoleLoggingEnabledChange }: LogsPageProps) {
  const entries = useLogBuffer(true);
  const [status, setStatus] = useExpiringStatus<string | null>(null, STATUS_MS);
  const logRef = useRef<HTMLTextAreaElement | null>(null);
  const atBottomRef = useRef(true);
  const text = entries.length > 0 ? formatLogBufferForExport() : 'No log entries captured yet.';

  useLayoutEffect(() => {
    const el = logRef.current;
    if (el && atBottomRef.current) el.scrollTop = el.scrollHeight;
  }, [text]);

  // A .txt file, so the share sheet offers AirDrop (it lands in the Mac's
  // Downloads) and Save to Files; plain text where files can't be shared.
  async function handleShare() {
    const exported = formatLogBufferForExport();
    const file = new File([exported], logFileName(), { type: 'text/plain' });
    try {
      if (navigator.canShare?.({ files: [file] })) await navigator.share({ files: [file] });
      else if (typeof navigator.share === 'function') await navigator.share({ text: exported });
      else {
        await navigator.clipboard.writeText(exported);
        setStatus('No share here -- copied instead');
      }
    } catch (err) {
      if (err instanceof DOMException && err.name === 'AbortError') return;
      setStatus("Couldn't share");
    }
  }

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(formatLogBufferForExport());
      setStatus('Copied');
    } catch {
      setStatus("Couldn't copy -- select the text manually");
    }
  }

  return (
    <>
      <textarea
        ref={logRef}
        readOnly
        className="debug-overlay__log"
        value={text}
        onScroll={(e) => {
          const el = e.currentTarget;
          atBottomRef.current = el.scrollHeight - el.scrollTop - el.clientHeight < 24;
        }}
        aria-label="Captured info log entries"
      />
      <div className="debug-overlay__actions">
        <button type="button" className="debug-overlay__btn debug-overlay__btn--primary" onClick={handleShare}>
          Share
        </button>
        <button type="button" className="debug-overlay__btn" onClick={handleCopy}>
          Copy
        </button>
        <button type="button" className="debug-overlay__btn" onClick={clearLogBuffer}>
          Clear
        </button>
        <span className="debug-overlay__status">{status ?? `${entries.length} lines`}</span>
      </div>
      <LookToggle label="Console Debug Logging" on={consoleLoggingEnabled} onChange={onConsoleLoggingEnabledChange} />
    </>
  );
}
