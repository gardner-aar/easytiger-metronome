import { info } from '../debug/log';
import { scheduleClick, type CancelableSound } from './clickSound';
import {
  CLICK_KITS,
  DERIVED_ROLES,
  FALLBACK_SYNTH_KIT,
  type ClickKitKey,
  type ClickRole,
} from './clickKits';
import { getKitBuffers, type KitBuffers } from './sampleBank';

// Which of a Click-Kit's three roles a slice plays. `countPosition` is the
// 0-indexed Count position, or null when Count is off (in which case there's
// no accent -- every main beat is a plain beat).
export function clickRole(isBeatStart: boolean, countPosition: number | null): ClickRole {
  if (!isBeatStart) return 'sub';
  return countPosition === 0 ? 'accent' : 'beat';
}

const dbToGain = (db: number): number => 10 ** (db / 20);

// Logged once per kit, not per slice -- this runs on the scheduler's hot
// path, and a kit that's not ready would otherwise log on every click.
const warnedFallback = new Set<ClickKitKey>();

// Schedules one click in the given Click-Kit at an absolute AudioContext
// time -- the single entry point for both the live scheduler and the
// Settings preview. Same schedule-ahead-of-time safety as scheduleClick
// (see clickSound.ts): start time is sample-accurate on the audio thread
// regardless of when this runs on the main thread, and cancel() is only
// safe before that start time.
//
// Synchronous on purpose (no awaiting a load): if a sample kit's buffers
// aren't ready it plays the fallback synth instead, so Play is never blocked
// by, or silently broken by, a network fetch or decode.
export function scheduleKitClick(
  audioContext: AudioContext,
  time: number,
  kitKey: ClickKitKey,
  role: ClickRole,
  masterGain: number,
): CancelableSound {
  const kit = CLICK_KITS[kitKey];
  if (kit.kind === 'sample') {
    const buffers = getKitBuffers(kitKey);
    if (buffers) return scheduleSample(audioContext, time, buffers, role, kit.trimDb, masterGain);
    if (!warnedFallback.has(kitKey)) {
      warnedFallback.add(kitKey);
      info(`[clickKit] ${kitKey} not loaded, playing ${FALLBACK_SYNTH_KIT.label} instead`);
    }
    return scheduleClick(audioContext, time, FALLBACK_SYNTH_KIT.presets[role], masterGain);
  }
  return scheduleClick(audioContext, time, kit.presets[role], masterGain);
}

function scheduleSample(
  audioContext: AudioContext,
  time: number,
  buffers: KitBuffers,
  role: ClickRole,
  trimDb: number,
  masterGain: number,
): CancelableSound {
  // An authored role plays as-is (its level is baked into the file); a
  // missing one is the `beat` sample re-pitched and re-leveled.
  const authored = buffers[role];
  const derived = authored ? DERIVED_ROLES.beat : DERIVED_ROLES[role];

  const source = audioContext.createBufferSource();
  source.buffer = authored ?? buffers.beat;
  source.playbackRate.value = derived.rate;

  const gain = audioContext.createGain();
  gain.gain.value = masterGain * dbToGain(trimDb) * derived.gain;

  source.connect(gain);
  gain.connect(audioContext.destination);
  source.start(time);

  // stop() before the start time means it never plays, same as
  // OscillatorNode -- see CancelableSound.
  return { cancel: () => source.stop() };
}
