import { error, info } from '../debug/log';
import { CLICK_KIT_KEYS, CLICK_KITS, type ClickKitKey, type ClickRole } from './clickKits';

// Decoded AudioBuffers for the sample Click-Kits (see clickKits.ts). Only
// `beat` is guaranteed; a role without an authored file is derived from it at
// play time (clickKit.ts).
export type KitBuffers = { beat: AudioBuffer } & Partial<Record<Exclude<ClickRole, 'beat'>, AudioBuffer>>;

const loaded = new Map<ClickKitKey, KitBuffers>();
// In-flight loads, so concurrent callers (StrictMode's double effect, the
// startup preload racing a Settings preview) share one fetch+decode. Entries
// are removed on failure so a later call retries.
const loading = new Map<ClickKitKey, Promise<boolean>>();

// Synchronous by design: the scheduler calls this from its hot path
// (MetronomeScheduler.scheduleNextSlice) and must never await a load. Returns
// null until the kit's `beat` has decoded, and the caller falls back to a
// synth kit -- see scheduleKitClick.
export function getKitBuffers(key: ClickKitKey): KitBuffers | null {
  return loaded.get(key) ?? null;
}

async function decodeFile(audioContext: AudioContext, url: string): Promise<AudioBuffer> {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`HTTP ${response.status} fetching ${url}`);
  // decodeAudioData resamples to the context's rate, so a 48kHz file on a
  // 44.1kHz context (or vice versa) just works; it also decodes fine while
  // the context is still 'suspended', so this never needs a user gesture.
  return audioContext.decodeAudioData(await response.arrayBuffer());
}

async function loadKitUncached(audioContext: AudioContext, key: ClickKitKey): Promise<boolean> {
  const kit = CLICK_KITS[key];
  if (kit.kind !== 'sample') return true;

  const start = performance.now();
  const roles = (Object.keys(kit.files) as ClickRole[]).filter((role) => kit.files[role]);
  const results = await Promise.allSettled(roles.map((role) => decodeFile(audioContext, kit.files[role]!)));

  const buffers: Partial<Record<ClickRole, AudioBuffer>> = {};
  results.forEach((result, i) => {
    if (result.status === 'fulfilled') {
      buffers[roles[i]] = result.value;
    } else {
      error(`[sampleBank] failed to load ${key}/${roles[i]}`, result.reason);
    }
  });

  // A missing optional role just gets derived from `beat`; a missing `beat`
  // means the kit is unusable and callers fall back to a synth kit.
  if (!buffers.beat) return false;
  loaded.set(key, buffers as KitBuffers);
  info(
    `[sampleBank] kit ${key} ready in ${(performance.now() - start).toFixed(1)}ms` +
      ` roles=${Object.keys(buffers).join(',')} ctxRate=${audioContext.sampleRate}`,
  );
  return true;
}

// Resolves true once the kit is usable (synth kits always are), false if it
// failed to load. Idempotent and safe to call concurrently.
export function whenKitReady(audioContext: AudioContext, key: ClickKitKey): Promise<boolean> {
  if (CLICK_KITS[key].kind === 'synth' || loaded.has(key)) return Promise.resolve(true);
  let promise = loading.get(key);
  if (!promise) {
    promise = loadKitUncached(audioContext, key)
      .catch((err) => {
        error(`[sampleBank] unexpected failure loading ${key}`, err);
        return false;
      })
      .then((ok) => {
        loading.delete(key);
        return ok;
      });
    loading.set(key, promise);
  }
  return promise;
}

// Loads every sample kit, the currently selected one first so a cold start
// is playable in its own voice as early as possible. Sequential rather than
// parallel for the same reason. Never throws.
export async function preloadClickKits(audioContext: AudioContext, selected: ClickKitKey): Promise<void> {
  const ordered = [selected, ...CLICK_KIT_KEYS.filter((key) => key !== selected)];
  for (const key of ordered) {
    await whenKitReady(audioContext, key);
  }
}
