import {
  normalizePersistedState,
  savePersistedState,
  suspendPersistence,
  type PersistedAppState,
} from './appState';
import { isStandalone } from '../pwa/installContext';

// Settings > Advanced > Backup & Restore: the whole persisted app state as
// text to copy off a device and paste back later (or into another device).
//
// JSON, because the loader is already JSON and already tolerant: import goes
// through normalizePersistedState, the same field-by-field validation that
// reads localStorage, so an export from an older or newer build restores
// whatever still makes sense -- unknown keys are ignored, an invalid value
// takes its default, and a key the export doesn't have keeps this device's
// current value. That tolerance is the compatibility story; `format` only
// needs bumping if the envelope below changes shape, not when settings are
// added or removed.
//
// Envelope:
//   { app, format, exportedAt, build, device: {...}, settings: {...} }
// A bare settings object (no envelope) is accepted on import too.

const APP_ID = 'easytiger';
// The app's old name (until 2026-10-11): backups made then still import.
const LEGACY_APP_IDS: readonly unknown[] = ['m4teachers'];
export const EXPORT_FORMAT = 1;

export interface ExportDevice {
  userAgent: string;
  platform: string;
  // CSS px @ devicePixelRatio, e.g. "390x844@3".
  screen: string;
  viewport: string;
  standalone: boolean;
  language: string;
  timeZone: string;
}

export interface ExportMeta {
  format: number | null;
  exportedAt: string | null;
  build: string | null;
  device: Partial<ExportDevice> | null;
}

function deviceInfo(): ExportDevice {
  let timeZone = '';
  try {
    timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
  } catch {
    // Not worth failing an export over.
  }
  return {
    userAgent: navigator.userAgent,
    platform: navigator.platform,
    screen: `${screen.width}x${screen.height}@${window.devicePixelRatio}`,
    viewport: `${window.innerWidth}x${window.innerHeight}`,
    standalone: isStandalone(),
    language: navigator.language,
    timeZone,
  };
}

export function buildExport(state: PersistedAppState): string {
  const envelope = {
    app: APP_ID,
    format: EXPORT_FORMAT,
    exportedAt: new Date().toISOString(),
    build: __BUILD_SHA__,
    device: deviceInfo(),
    settings: state,
  };
  return JSON.stringify(envelope, null, 2);
}

export type ParsedImport =
  | { ok: false; error: string }
  | {
      ok: true;
      settings: PersistedAppState;
      meta: ExportMeta | null;
      // Setting names, for the preview: what will change, what the export
      // didn't have (kept as on this device), what it had but this build
      // can't use (took the default), and what this build doesn't know.
      changed: string[];
      missing: string[];
      invalid: string[];
      unknown: string[];
      newerFormat: boolean;
    };

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);

// Compares by value (nested looks are objects, and a fresh parse is never
// the same reference).
const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

export function parseImport(text: string, current: PersistedAppState): ParsedImport {
  let parsed: unknown;
  try {
    parsed = JSON.parse(text.trim());
  } catch {
    return { ok: false, error: "That isn't valid settings text. Paste the whole export, from { to }." };
  }
  if (!isObject(parsed)) return { ok: false, error: "That isn't a settings export." };

  const hasEnvelope = isObject(parsed.settings);
  if (hasEnvelope && parsed.app !== undefined && parsed.app !== APP_ID && !LEGACY_APP_IDS.includes(parsed.app)) {
    return { ok: false, error: 'That export is from a different app.' };
  }
  const raw = hasEnvelope ? (parsed.settings as Record<string, unknown>) : parsed;
  const meta: ExportMeta | null = hasEnvelope
    ? {
        format: typeof parsed.format === 'number' ? parsed.format : null,
        exportedAt: typeof parsed.exportedAt === 'string' ? parsed.exportedAt : null,
        build: typeof parsed.build === 'string' ? parsed.build : null,
        device: isObject(parsed.device) ? (parsed.device as Partial<ExportDevice>) : null,
      }
    : null;

  const keys = Object.keys(current) as (keyof PersistedAppState)[];
  const missing = keys.filter((k) => !(k in raw));
  const unknown = Object.keys(raw).filter((k) => !(k in current));
  if (missing.length === keys.length) {
    return { ok: false, error: 'No settings this app knows were found in that text.' };
  }

  // Missing keys keep this device's value; everything present is validated.
  const settings = normalizePersistedState({ ...current, ...raw });
  const invalid = keys.filter((k) => k in raw && !same(settings[k], raw[k]));
  const changed = keys.filter((k) => !same(settings[k], current[k]));

  return {
    ok: true,
    settings,
    meta,
    changed,
    missing,
    invalid,
    unknown,
    newerFormat: meta?.format != null && meta.format > EXPORT_FORMAT,
  };
}

// Saves the restored settings and reloads, so every piece of the app starts
// from them the way it does from a normal launch. Persistence is suspended
// first: a debounced save of the old state could otherwise land after this.
export function applyImport(settings: PersistedAppState): void {
  savePersistedState(settings);
  suspendPersistence();
  window.location.reload();
}
