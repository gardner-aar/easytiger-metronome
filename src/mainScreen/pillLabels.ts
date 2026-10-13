import { animationLabel } from '../animation/animationList';
import type { DownbeatFlash } from '../animation/downbeatFlash';
import { DRUM_GROOVES, type DrumGrooveKey } from '../audio/drumGrooves';
import type { CountValue, SoundMode, SubdivisionValue } from '../audio/scheduler';
import { formatCountSub, formatCountSubValues } from '../clickConfig/types';
import type { AnimationKey } from '../persistence/appState';

// The main screen's two pill buttons (TopBar's Visual, BpmSoundRow's Sound)
// sum up their sheet's settings as short parts joined by a small dot, leaving
// out whatever is off. Pure, so the wording is easy to check.

// "Pendulum · Count · Flash". Count only where the Beat Counter actually
// shows (never on Bounce, which shows the bar itself, or with Count and Sub
// both off -- MainScreen's beatCounterNA); "Dots" with Count off, where it's
// just the Sub's dots (2026-10-09). Flash only with a
// Count: with Count off there's no beat 1, so nothing flashes.
export function visualPillParts(
  animationKey: AnimationKey,
  beatCounter: boolean,
  beatCounterAvailable: boolean,
  downbeatFlash: DownbeatFlash,
  count: CountValue,
): string[] {
  const parts = [animationLabel(animationKey)];
  if (beatCounter && beatCounterAvailable) parts.push(count === null ? 'Dots' : 'Count');
  if (downbeatFlash !== 'off' && count !== null) parts.push('Flash');
  return parts;
}

// Click mode: "Count 4 | Sub 2S" (2026-10-11), both always shown, "off" when
// off ("–" was tried the same day), swing as the Sound sheet's chips write it
// ("2S"). No Click Sound: it didn't fit beside them ("Wo..." at 390px).
// Drums: the groove's name and its own Count and Sub, "Pop/Rock · 4 | 2"
// (2026-10-12; the name alone before that), without the mode ("Drums" went
// 2026-10-11).
export function soundPillParts(
  soundMode: SoundMode,
  pattern: { count: CountValue; subdivision: SubdivisionValue; swing: boolean },
  drumGrooveKey: DrumGrooveKey,
): string[] {
  if (soundMode === 'drums') return drumGroovePillParts(drumGrooveKey);
  return [formatCountSub(pattern)];
}

// A groove's name and its Count | Sub, for the pill and the Sound sheet's
// Groove list.
export function drumGroovePillParts(key: DrumGrooveKey): string[] {
  const groove = DRUM_GROOVES[key];
  return [groove.label, formatCountSubValues(groove)];
}

// The same for a screen reader: commas, the groove's bare values named, and
// "swing" spelled out.
export function soundPillAriaLabel(parts: readonly string[]): string {
  return `Sound: ${parts.map(spokenPart).join(', ')}`;
}

export function spokenPart(part: string): string {
  return part
    .replace(/^(\w+) \| (\w+)$/, 'Count $1 | Sub $2')
    .replace(' | ', ', ')
    .replace(/Sub (\d)S$/, 'Sub $1 swing');
}
