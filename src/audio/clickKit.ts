import { info } from '../debug/log';
import { scheduleClick, type CancelableSound } from './clickSound';
import {
  CLICK_KITS,
  DERIVED_ROLES,
  FALLBACK_SYNTH_KEY,
  FALLBACK_SYNTH_KIT,
  type ClickKitKey,
  type ClickRole,
  type ClickRoleGainsDb,
} from './clickKits';
import { getOutputBus } from './outputBus';
import { getKitBuffers, type KitBuffers } from './sampleBank';
import { getSynthBuffer } from './synthBank';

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
  roleGainsDb: ClickRoleGainsDb,
): CancelableSound {
  const kit = CLICK_KITS[kitKey];
  if (kit.kind === 'sample') {
    const buffers = getKitBuffers(kitKey);
    if (buffers) {
      return scheduleSample(audioContext, time, buffers, role, kit.trimDb + roleGainsDb[role], masterGain);
    }
    if (!warnedFallback.has(kitKey)) {
      warnedFallback.add(kitKey);
      info(`[clickKit] ${kitKey} not loaded, playing ${FALLBACK_SYNTH_KIT.label} instead`);
    }
    return scheduleSynth(audioContext, time, FALLBACK_SYNTH_KEY, role, masterGain);
  }
  return scheduleSynth(audioContext, time, kitKey, role, masterGain);
}

// A synth kit plays its pre-rendered click (synthBank.ts -- why it's not
// synthesized per click), or the live synth until that's ready.
function scheduleSynth(
  audioContext: AudioContext,
  time: number,
  kitKey: ClickKitKey,
  role: ClickRole,
  masterGain: number,
): CancelableSound {
  const buffer = getSynthBuffer(audioContext, kitKey, role);
  if (buffer) return scheduleBuffer(audioContext, time, buffer, 1, masterGain);
  const kit = CLICK_KITS[kitKey];
  const preset = kit.kind === 'synth' ? kit.presets[role] : FALLBACK_SYNTH_KIT.presets[role];
  return scheduleClick(audioContext, time, preset, masterGain);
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
  return scheduleBuffer(
    audioContext,
    time,
    authored ?? buffers.beat,
    derived.rate,
    masterGain * dbToGain(trimDb) * derived.gain,
  );
}

// One buffer at a constant gain: how every sample click, and every rendered
// synth click, plays.
function scheduleBuffer(
  audioContext: AudioContext,
  time: number,
  buffer: AudioBuffer,
  rate: number,
  level: number,
): CancelableSound {
  const source = audioContext.createBufferSource();
  source.buffer = buffer;
  source.playbackRate.value = rate;

  const gain = audioContext.createGain();
  gain.gain.value = level;

  source.connect(gain);
  gain.connect(getOutputBus(audioContext));
  source.start(time);

  // stop() before the start time means it never plays, same as
  // OscillatorNode -- see CancelableSound. But once the click has started,
  // stop() would chop its ringing tail mid-decay, which is a clearly audible
  // cutoff on a 100-300ms sample (a 40-60ms synth blip hid it): the
  // scheduler's committed list is only pruned on its next tick, so a Stop
  // right after a click can still reach here for a sound that's already
  // playing. Let that one ring out naturally instead.
  return {
    cancel: () => {
      if (audioContext.currentTime < time) source.stop();
    },
  };
}
