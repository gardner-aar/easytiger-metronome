import { useEffect, useMemo, useState } from 'react';
import type { PersistedAppState } from '../persistence/appState';
import { applyImport, buildExport, parseImport, type ParsedImport } from '../persistence/configExport';

const STATUS_MS = 2500;

interface BackupRestoreProps {
  // The live persisted state (MainScreen's persistedSnapshot).
  current: PersistedAppState;
}

// Settings > Advanced > Backup & Restore (configExport.ts has the format).
// Export: the text, with Copy and (where the browser has it) Share -- on an
// iPhone the share sheet can save it to Notes or Files. Restore: paste, Check
// shows what it would change, then a second tap applies it and reloads.
export function BackupRestore({ current }: BackupRestoreProps) {
  // Built once per visit to the page, so the timestamp is when you opened it
  // and the text doesn't shift under a selection.
  const [exportText] = useState(() => buildExport(current));
  const [status, setStatus] = useState<string | null>(null);
  const [pasted, setPasted] = useState('');
  const [checked, setChecked] = useState<ParsedImport | null>(null);
  const [confirming, setConfirming] = useState(false);

  useEffect(() => {
    if (!status) return;
    const timer = setTimeout(() => setStatus(null), STATUS_MS);
    return () => clearTimeout(timer);
  }, [status]);

  const canShare = typeof navigator.share === 'function';
  const canReadClipboard = typeof navigator.clipboard?.readText === 'function';

  async function handleCopy() {
    try {
      await navigator.clipboard.writeText(exportText);
      setStatus('Copied to clipboard');
    } catch {
      setStatus("Couldn't copy -- select the text above manually");
    }
  }

  async function handleShare() {
    try {
      await navigator.share({ title: 'Metronome settings', text: exportText });
    } catch {
      // Cancelled, or not allowed -- Copy is still there.
    }
  }

  async function handlePaste() {
    try {
      const text = await navigator.clipboard.readText();
      setPasted(text);
      setChecked(null);
      setConfirming(false);
    } catch {
      setStatus("Couldn't read the clipboard -- paste into the box instead");
    }
  }

  function handleCheck() {
    setChecked(parseImport(pasted, current));
    setConfirming(false);
  }

  function handleRestore() {
    if (!checked?.ok) return;
    if (!confirming) {
      setConfirming(true);
      return;
    }
    applyImport(checked.settings);
  }

  return (
    <>
      <h3 className="settings-section-title">Export</h3>
      <p className="settings-info-logs__hint">
        Every setting on this device, plus when, where and on which build it was exported. Keep it somewhere safe (a
        note, an email to yourself) to restore later or copy to another device.
      </p>
      <textarea
        readOnly
        className="settings-info-logs__textarea settings-backup__text"
        value={exportText}
        onFocus={(e) => e.currentTarget.select()}
        aria-label="Settings export"
      />
      <div className="settings-info-logs__actions">
        <button type="button" className="settings-restore__btn" onClick={handleCopy}>
          Copy to Clipboard
        </button>
        {canShare && (
          <button type="button" className="settings-restore__btn" onClick={handleShare}>
            Share…
          </button>
        )}
      </div>

      <h3 className="settings-section-title">Restore</h3>
      <p className="settings-info-logs__hint">
        Paste an export, then Check to see what it would change. Settings it doesn't include stay as they are. Export
        first if you might want the current ones back.
      </p>
      <textarea
        className="settings-info-logs__textarea settings-backup__text"
        value={pasted}
        onChange={(e) => {
          setPasted(e.target.value);
          setChecked(null);
          setConfirming(false);
        }}
        placeholder="Paste settings here"
        spellCheck={false}
        autoCapitalize="off"
        autoCorrect="off"
        aria-label="Settings to restore"
      />
      <div className="settings-info-logs__actions">
        {canReadClipboard && (
          <button type="button" className="settings-restore__btn" onClick={handlePaste}>
            Paste
          </button>
        )}
        <button type="button" className="settings-restore__btn" onClick={handleCheck} disabled={pasted.trim() === ''}>
          Check
        </button>
      </div>

      {checked && !checked.ok && <p className="settings-backup__error">{checked.error}</p>}
      {checked?.ok && <ImportPreview parsed={checked} />}
      {checked?.ok && (
        <div className="settings-restore">
          <button
            type="button"
            className="settings-restore__btn"
            onClick={handleRestore}
            disabled={checked.changed.length === 0}
          >
            {checked.changed.length === 0
              ? 'Nothing to change'
              : confirming
                ? 'Tap again to restore and reload'
                : 'Restore These Settings'}
          </button>
        </div>
      )}

      {status && <span className="settings-restore__status">{status}</span>}
    </>
  );
}

function ImportPreview({ parsed }: { parsed: Extract<ParsedImport, { ok: true }> }) {
  const { meta } = parsed;
  const exportedAt = useMemo(() => {
    if (!meta?.exportedAt) return null;
    const d = new Date(meta.exportedAt);
    return Number.isNaN(d.getTime()) ? meta.exportedAt : d.toLocaleString();
  }, [meta]);
  const device = meta?.device ? [meta.device.platform, meta.device.screen].filter(Boolean).join(', ') : null;

  return (
    <div className="settings-backup__preview">
      {meta ? (
        <p>
          Exported {exportedAt ?? 'at an unknown time'}
          {meta.build && <> from build {meta.build}</>}
          {device && <> on {device}</>}.
        </p>
      ) : (
        <p>No export details (plain settings).</p>
      )}
      {parsed.newerFormat && <p>Made by a newer version of the app: anything this version doesn't know is skipped.</p>}
      <PreviewList label="Will change" keys={parsed.changed} />
      <PreviewList label="Not in the export, kept as they are" keys={parsed.missing} />
      <PreviewList label="Not usable in this version, reset to default (all or part)" keys={parsed.invalid} />
      <PreviewList label="Unknown to this version, skipped" keys={parsed.unknown} />
    </div>
  );
}

function PreviewList({ label, keys }: { label: string; keys: string[] }) {
  if (keys.length === 0) return null;
  return (
    <p>
      <strong>
        {label} ({keys.length}):
      </strong>{' '}
      {keys.join(', ')}
    </p>
  );
}
