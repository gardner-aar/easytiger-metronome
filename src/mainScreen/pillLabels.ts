import { animationLabel } from '../animation/animationList';
import type { DownbeatFlash } from '../animation/downbeatFlash';
import { DRUM_GROOVES, type DrumGrooveKey } from '../audio/drumGrooves';
import type { CountValue, SoundMode, SubdivisionValue } from '../audio/scheduler';
import { formatCountSubParts } from '../clickConfig/types';
import type { AnimationKey } from '../persistence/appState';

// The main screen's two pill buttons (TopBar's Visual, BpmSoundRow's Sound)
// sum up their sheet's settings as short parts joined by a small dot, leaving
// out whatever is off. Pure, so the wording is easy to check.

// "Pendulum · Flash". Flash only with a Count: with Count off there's no
// beat 1, so nothing flashes. (A "#Dots" part for the Beat Counter strip went
// with the strip, 2026-12-11.)
export function visualPillParts(animationKey: AnimationKey, downbeatFlash: DownbeatFlash, count: CountValue): string[] {
  const parts = [animationLabel(animationKey)];
  if (downbeatFlash !== 'off' && count !== null) parts.push('Flash');
  return parts;
}

// The same for a screen reader.
export function visualPillAriaLabel(parts: readonly string[]): string {
  return `Visual: ${parts.join(', ')}`;
}

// Click mode: "Count 4 | Sub 2S" (2026-10-11), both always shown, "off" when
// off ("–" was tried the same day), swing as the Sound sheet's chips write it
// ("2S"). No Click Sound: it didn't fit beside them ("Wo..." at 390px).
// Drums: just the groove's name, likewise without the mode ("Drums" went the
// same day), which leaves room for the longer names. (Its own Count | Sub,
// "Pop/Rock · 4 | 2", was tried 2026-10-12 and found more confusing than
// helpful.) Click mode's two parts are joined by " | " (PillParts'
// separator), and stacked on two lines in phone landscape, where the pill
// is too narrow for one (2026-10-14).
export function soundPillParts(
  soundMode: SoundMode,
  pattern: { count: CountValue; subdivision: SubdivisionValue; swing: boolean },
  drumGrooveKey: DrumGrooveKey,
): string[] {
  if (soundMode === 'drums') return [DRUM_GROOVES[drumGrooveKey].label];
  return formatCountSubParts(pattern);
}

// The same for a screen reader: a comma, and "swing" spelled out.
export function soundPillAriaLabel(parts: readonly string[]): string {
  return `Sound: ${parts.map((p) => p.replace(/Sub (\d)S$/, 'Sub $1 swing')).join(', ')}`;
}
