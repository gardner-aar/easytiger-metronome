import { clickRole, scheduleKitClick } from './clickKit';
import type { CancelableSound } from './clickSound';
import type { ClickKitKey, ClickRoleGainsDb } from './clickKits';
import { sliceDurationSeconds } from './scheduler';

// How many beats the Click Sound picker's audio preview plays -- long
// enough to hear a sound's accent and subdivision character (two bars of the
// fixed pattern below, so it ends on a bar line), short enough not to feel like a second metronome
// starting up.
const PREVIEW_BEATS = 6;

// Same head-start rationale as MetronomeScheduler.start()'s own
// nextNoteTime -- gives the very first scheduled click a moment to actually
// commit before its start time arrives.
const PREVIEW_START_LEAD_SEC = 0.05;

// The preview always plays this fixed pattern, never the user's current
// Count/Subdivision/BPM, so every preview has an accent, plain beats and
// subdivision ticks to judge a sound by (and so comparing sounds or Filter
// settings against each other is apples to apples). Two bars of 3 at 88 BPM.
// Shared with the Sound sheet's looping preview (useSoundPreview.ts), whose
// Drum Groove preview plays at this same tempo.
export const PREVIEW_PATTERN = { count: 3, subdivision: 2, swing: false } as const;
export const PREVIEW_BPM = 88;

// Settings > Click Sound: a one-shot audio-only preview of a fixed Click
// pattern (see PREVIEW_PATTERN) in a candidate Click-Kit, inspired by iOS's
// alarm sound picker. Always uses the Click-Kit engine (never drum hits) even
// if Drums mode is the metronome's active sound mode -- SettingsSheet.tsx only
// calls this while the metronome itself is stopped, so there's no live
// scheduler state to coordinate with, just a fixed timeline of clicks laid out
// up front. It plays through the same output chain as the real metronome, so
// the Filter setting is audible here. SettingsSheet also awaits the kit's
// samples (whenKitReady) before calling this, so a sample kit plays in its own
// voice rather than the fallback synth.
export function playClickPreview(
  audioContext: AudioContext,
  clickKit: ClickKitKey,
  volume: number,
  roleGainsDb: ClickRoleGainsDb,
): CancelableSound {
  const pattern = PREVIEW_PATTERN;
  const subCount = pattern.subdivision ?? 1;
  const vertexCount = pattern.count ?? 1;
  const secondsPerBeat = 60 / PREVIEW_BPM;

  const sounds: CancelableSound[] = [];
  let time = audioContext.currentTime + PREVIEW_START_LEAD_SEC;
  let beatPosition = 0;

  for (let beat = 0; beat < PREVIEW_BEATS; beat++) {
    for (let subIndex = 0; subIndex < subCount; subIndex++) {
      const isBeatStart = subIndex === 0;
      const countPosition = pattern.count !== null ? beatPosition : null;
      sounds.push(
        scheduleKitClick(audioContext, time, clickKit, clickRole(isBeatStart, countPosition), volume, roleGainsDb),
      );
      time += sliceDurationSeconds(secondsPerBeat, subCount, subIndex, pattern.swing);
    }
    beatPosition = (beatPosition + 1) % vertexCount;
  }

  return { cancel: () => sounds.forEach((sound) => sound.cancel()) };
}
