import { error } from './log';

// Global crash catching (2026-12-08): errors nothing else caught -- a throw in
// a timer, an event listener, the animation loop or the scheduler, and promise
// rejections nobody handled -- go to Info Logs, so a tester's report has
// them. Render crashes are ErrorBoundary.tsx's. No popup: most of these don't
// break the app, and a surprise popup mid-lesson is worse than a log line.
//
// Only runtime errors: a <script>/<link> that fails to load fires 'error' on
// the element (seen here only in the capture phase), and index.html's
// stale-asset guard handles that.

// An error in the animation loop would repeat every frame and push every
// other line out of the 200-entry buffer: each message is logged this many
// times, then only counted, with one "repeated N more times" line per
// message at most every SUMMARY_INTERVAL_MS while it keeps happening.
const MAX_REPEATS = 3;
const SUMMARY_INTERVAL_MS = 30_000;
const MAX_STACK_CHARS = 1200;

const seen = new Map<string, number>();
const suppressed = new Map<string, number>();
let summaryTimer: ReturnType<typeof setTimeout> | undefined;

function shortStack(err: unknown): string | undefined {
  if (!(err instanceof Error) || !err.stack) return undefined;
  return err.stack.length > MAX_STACK_CHARS ? `${err.stack.slice(0, MAX_STACK_CHARS)}…` : err.stack;
}

function flushSummary() {
  summaryTimer = undefined;
  for (const [key, count] of suppressed) error(`[global] repeated ${count} more times: ${key}`);
  suppressed.clear();
}

function report(kind: string, message: string, data: Record<string, unknown>) {
  const key = `${kind}: ${message}`;
  const count = (seen.get(key) ?? 0) + 1;
  seen.set(key, count);
  if (count <= MAX_REPEATS) {
    error(`[global] ${key}`, data);
    return;
  }
  suppressed.set(key, (suppressed.get(key) ?? 0) + 1);
  summaryTimer ??= setTimeout(flushSummary, SUMMARY_INTERVAL_MS);
}

function onError(event: Event) {
  if (!(event instanceof ErrorEvent)) return;
  const { message, filename, lineno, colno } = event;
  report('error', message || String(event.error), {
    at: filename ? `${filename}:${lineno}:${colno}` : undefined,
    stack: shortStack(event.error),
  });
}

function onRejection(event: PromiseRejectionEvent) {
  const reason: unknown = event.reason;
  const message = reason instanceof Error ? `${reason.name}: ${reason.message}` : String(reason);
  report('unhandled rejection', message, { stack: shortStack(reason) });
}

let installed = false;

export function installGlobalErrorHandlers(): void {
  if (installed) return;
  installed = true;
  window.addEventListener('error', onError);
  window.addEventListener('unhandledrejection', onRejection);
}
