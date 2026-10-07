import { animationLabel } from '../animation/animationList';
import type { DownbeatFlash } from '../animation/downbeatFlash';
import { CLICK_KITS, type ClickKitKey } from '../audio/clickKits';
import { DRUM_GROOVES, type DrumGrooveKey } from '../audio/drumGrooves';
import type { CountValue, SoundMode, SubdivisionValue } from '../audio/scheduler';
import type { AnimationKey } from '../persistence/appState';

// The main screen's two pill buttons (TopBar's Visual, BpmSoundRow's Sound)
// sum up their sheet's settings as short parts joined by a small dot, leaving
// out whatever is off. Pure, so the wording is easy to check.

// "Pendulum · Count · Flash". Count only where the Beat Counter actually
// shows (never on Bounce, which shows the bar itself). Flash only with a
// Count: with Count off there's no beat 1, so nothing flashes.
export function visualPillParts(
  animationKey: AnimationKey,
  beatCounter: boolean,
  beatCounterAvailable: boolean,
  downbeatFlash: DownbeatFlash,
  count: CountValue,
): string[] {
  const parts = [animationLabel(animationKey)];
  if (beatCounter && beatCounterAvailable) parts.push('Count');
  if (downbeatFlash !== 'off' && count !== null) parts.push('Flash');
  return parts;
}

// Click mode: "Count 4 · Sub 2 · Wood" (swing "Sub 2s"; Count or Sub off
// leaves that part out). Drums: "Drums", then the groove.
export function soundPillParts(
  soundMode: SoundMode,
  pattern: { count: CountValue; subdivision: SubdivisionValue; swing: boolean },
  clickKit: ClickKitKey,
  drumGrooveKey: DrumGrooveKey,
): string[] {
  if (soundMode === 'drums') return ['Drums', DRUM_GROOVES[drumGrooveKey].label];
  const { count, subdivision, swing } = pattern;
  const swung = swing && (subdivision === 2 || subdivision === 4);
  const parts: string[] = [];
  if (count !== null) parts.push(`Count ${count}`);
  if (subdivision !== null) parts.push(`Sub ${subdivision}${swung ? 's' : ''}`);
  parts.push(CLICK_KITS[clickKit].label);
  return parts;
}
