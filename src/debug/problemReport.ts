import { getInstallContext } from '../pwa/installContext';
import { formatLogBufferForExport } from './log';

// Report a Problem (2026-12-08): a mailto: link with the build, the device
// and the recent Info Logs filled in, chosen over Sentry -- no third party,
// no account, and the tester sees everything before it's sent. Used by
// Settings > Report a Problem (ReportPage.tsx) and the crash screen
// (ErrorBoundary.tsx).
//
// TODO: the dedicated feedback address, once it exists. It ships in the
// public bundle, so never a personal address. While empty, the email opens
// with no recipient and the tester types the address they were given.
export const REPORT_EMAIL = '';

// Some mail handlers (desktop Outlook, older webmail) cut a mailto: URL
// around 2,000 characters; iOS and macOS Mail take far more. The body is
// trimmed to this, dropping the oldest log lines first; Copy Details always
// has the whole thing.
const MAX_MAILTO_BODY_CHARS = 6000;

function buildTime(): string {
  const built = new Date(__BUILD_TIME__);
  return Number.isNaN(built.getTime()) ? 'unknown' : built.toISOString();
}

// What's about the device and the build: no settings or anything personal.
function deviceLines(): string[] {
  let context = 'unknown';
  try {
    context = getInstallContext();
  } catch {
    // Never let the report itself fail.
  }
  return [
    `Build: ${__BUILD_SHA__} (${buildTime()})`,
    `Running in: ${context}`,
    `Screen: ${window.innerWidth}x${window.innerHeight} @${window.devicePixelRatio}x`,
    `Reported: ${new Date().toISOString()}`,
  ];
}

// The full text: device and build lines, then the Info Logs export (which
// starts with the build and the user agent).
export function buildReportDetails(): string {
  return [...deviceLines(), '', formatLogBufferForExport()].join('\n');
}

export type ReportSource = 'settings' | 'crash';

function subjectFor(source: ReportSource): string {
  return source === 'crash' ? 'EasyTiger crashed' : 'EasyTiger problem report';
}

function bodyFor(source: ReportSource, details: string): string {
  const prompt =
    source === 'crash'
      ? 'What were you doing when it stopped working?'
      : 'What happened? What did you expect instead?';
  return `${prompt}\n\n\n\n-- Details for the developer (please leave these in) --\n${details}`;
}

// Keeps the head (device lines, log header) and the newest log lines.
function trimDetails(details: string, budget: number): string {
  if (details.length <= budget) return details;
  const lines = details.split('\n');
  const head = lines.slice(0, 7);
  const tail: string[] = [];
  let used = head.join('\n').length + 40;
  for (let i = lines.length - 1; i >= head.length; i--) {
    used += lines[i].length + 1;
    if (used > budget) break;
    tail.unshift(lines[i]);
  }
  return [...head, '[... older log lines left out ...]', ...tail].join('\n');
}

export function buildReportMailto(source: ReportSource): string {
  const details = trimDetails(buildReportDetails(), MAX_MAILTO_BODY_CHARS);
  const subject = encodeURIComponent(subjectFor(source));
  const body = encodeURIComponent(bodyFor(source, details));
  return `mailto:${REPORT_EMAIL}?subject=${subject}&body=${body}`;
}
