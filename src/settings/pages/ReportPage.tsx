import { info } from '../../debug/log';
import { buildReportDetails, buildReportMailto, REPORT_EMAIL } from '../../debug/problemReport';
import { SettingsPageShell } from '../settingsParts';
import { useExpiringStatus } from '../useExpiringStatus';
import { STATUS_DURATION_MS, type PageProps } from './types';

// Settings > Report a Problem (2026-12-08): an email with the build, the
// device and recent Info Logs filled in (src/debug/problemReport.ts), laid out
// like Check for Update. Copy Details is for a device with no mail app set up,
// where the mailto: link does nothing.
export function ReportPage({ headerSlot, onBack, onDone }: PageProps) {
  const [status, setStatus] = useExpiringStatus<string | null>(null, STATUS_DURATION_MS);

  async function copyDetails() {
    try {
      await navigator.clipboard.writeText(buildReportDetails());
      setStatus('Copied');
    } catch {
      setStatus("Couldn't copy");
    }
  }

  return (
    <SettingsPageShell title="Report a Problem" onBack={onBack} onDone={onDone} headerSlot={headerSlot}>
      <div className="settings-check">
        <p className="settings-check__title">Something not working?</p>
        <p className="settings-check__text">
          This opens an email to the developer. Say what happened; details about this device and what EasyTiger was
          doing are filled in for you.
        </p>
        {/* The href is built on the press, so the newest log lines are in it. */}
        <a
          className="settings-check__btn settings-check__btn--primary settings-check__btn--link"
          href="mailto:"
          onClick={(e) => {
            info('[report] Settings: Write Email');
            e.currentTarget.href = buildReportMailto('settings');
          }}
        >
          Write Email
        </a>
        <button type="button" className="settings-check__btn" onClick={copyDetails}>
          {status ?? 'Copy Details'}
        </button>
        <p className="settings-check__text settings-check__text--small">
          No email app? Copy Details, then paste them into a message to {REPORT_EMAIL}.
        </p>
      </div>
    </SettingsPageShell>
  );
}
