// Runtime-toggleable, leveled dev logging + local capture, replacing the
// old `if (import.meta.env.DEV) console.log(...)` pattern. That gate was a
// Vite BUILD-TIME constant -- Rollup dead-code-eliminates it in production,
// which is exactly why it was useless: this app deploys to Vercel via plain
// `npm run build` with no separate dev/staging build, so `import.meta.env.DEV`
// is `false` on every single deployed URL, always. Nothing gated on it can
// ever be seen outside a local `npm run dev` session.
//
// Three levels, not a single on/off flag:
// - debug: high-frequency tracing (e.g. the scheduler's per-slice tick).
//   Console-only, never captured, gated by the runtime toggle (off by
//   default). Fine to lose if nobody was watching live.
// - info: meaningful, low-frequency lifecycle/diagnostic events (a state
//   transition, a settings fallback, a queued pattern change landing late).
//   ALWAYS captured into the ring buffer regardless of the toggle -- a bug
//   report needs to be possible even if nobody thought to enable logging
//   beforehand. Live console printing is gated by the same toggle as debug.
// - error: real failures. Always both console.error'd and captured,
//   unconditionally, no toggle involved -- rare by nature, so no volume
//   concern, and the single highest-value thing to have in a bug report.
//
// Standalone module, not wired into PersistedAppState/React state: its
// consumers (scheduler.ts, audioEngine.ts) are plain modules with no access
// to React state, and toggling needs to take effect on the very next call,
// not after appState.ts's 400ms debounced save.
export type LogLevel = 'debug' | 'info' | 'error';

export interface LogEntry {
  level: LogLevel;
  message: string;
  data?: unknown;
  at: number;
}

// Dedicated key, not folded into appState.ts's `m4teachers.appState.v1` blob
// -- this is developer/tester instrumentation, not product config a teacher
// sets once, and it needs to be readable/writable instantly by plain
// modules without going through loadPersistedState()/the debounced save.
const STORAGE_KEY = 'm4teachers.devLogging.v1';

// In-memory only, capped -- simplest, avoids localStorage write-amplification
// and quota concerns, and is enough for a live debugging/testing session.
// The one real gap (a forced reload wiping this right when something
// interesting happened) is handled separately in main.tsx via a small
// sessionStorage breadcrumb, not by persisting this whole buffer.
const RING_BUFFER_MAX = 200;
const ring: LogEntry[] = [];

function readInitialEnabled(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) === '1';
  } catch {
    // Private browsing / storage disabled -- default off.
    return false;
  }
}

let consoleEnabled = readInitialEnabled();

export function isConsoleLoggingEnabled(): boolean {
  return consoleEnabled;
}

// Synchronous, same-tab-instant update -- deliberately not relying on the
// `storage` event, which only fires in OTHER tabs, never the one that made
// the change.
export function setConsoleLoggingEnabled(next: boolean): void {
  consoleEnabled = next;
  try {
    localStorage.setItem(STORAGE_KEY, next ? '1' : '0');
  } catch {
    // Best-effort persistence only, same tolerance as savePersistedState.
  }
}

function pushToRing(entry: LogEntry): void {
  ring.push(entry);
  if (ring.length > RING_BUFFER_MAX) ring.shift();
}

export function debug(message: string, data?: unknown): void {
  if (!consoleEnabled) return;
  if (data !== undefined) console.log(`[debug] ${message}`, data);
  else console.log(`[debug] ${message}`);
}

export function info(message: string, data?: unknown): void {
  pushToRing({ level: 'info', message, data, at: Date.now() });
  if (!consoleEnabled) return;
  if (data !== undefined) console.log(`[info] ${message}`, data);
  else console.log(`[info] ${message}`);
}

export function error(message: string, data?: unknown): void {
  pushToRing({ level: 'error', message, data, at: Date.now() });
  if (data !== undefined) console.error(`[error] ${message}`, data);
  else console.error(`[error] ${message}`);
}

export function getLogBuffer(): readonly LogEntry[] {
  return ring;
}

export function clearLogBuffer(): void {
  ring.length = 0;
}

// Guards against a circular reference or other non-serializable value in a
// log call's `data` -- a bug in what's being logged shouldn't break the
// export feature itself.
function safeStringify(data: unknown): string {
  try {
    return JSON.stringify(data);
  } catch {
    return String(data);
  }
}

// Plain-text export for the Debug Logs page's Copy button -- includes the
// build SHA and user agent per CLAUDE.md's own logging guidance ("include an
// app version/build identifier in every log or report"), so a pasted report
// is self-contained without the developer needing to ask follow-up
// questions just to know what they're looking at.
export function formatLogBufferForExport(): string {
  const header = `Metronome for Teachers -- build ${__BUILD_SHA__} -- ${navigator.userAgent}`;
  const lines = ring.map((entry) => {
    const time = new Date(entry.at).toISOString();
    const dataSuffix = entry.data !== undefined ? ` ${safeStringify(entry.data)}` : '';
    return `[${time}] [${entry.level}] ${entry.message}${dataSuffix}`;
  });
  return [header, '', ...lines].join('\n');
}
