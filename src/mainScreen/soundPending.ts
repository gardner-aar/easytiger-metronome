import { subdivisionLabel } from '../clickConfig/options';
import type { DrumGrooveKey } from '../audio/drumGrooves';
import type { CountValue, PendingTransition, SoundMode } from '../audio/scheduler';

// What the scheduler's queued change (usePendingTransition.ts) is waiting to
// apply, split by control: undefined means that control has nothing pending
// (null is a real value -- Count off). Shared by the Sound pill's QueuedFill
// and the Sound sheet's pulsing chips/rows. (Was inline in the removed
// PatternControlsRow.tsx.)
export interface SoundPending {
  mode?: SoundMode;
  count?: CountValue;
  // The Sub option's label ("@2s"), since Sub and Swing are one choice.
  subdivisionLabel?: string;
  grooveKey?: DrumGrooveKey;
}

export function soundPending(pending: PendingTransition | null): SoundPending {
  if (!pending) return {};
  const out: SoundPending = {};
  if (pending.from.soundMode !== pending.to.soundMode) out.mode = pending.to.soundMode;
  if (pending.to.soundMode === 'click') {
    const { from, to } = pending;
    if (from.pattern.count !== to.pattern.count) out.count = to.pattern.count;
    if (from.pattern.subdivision !== to.pattern.subdivision || from.pattern.swing !== to.pattern.swing) {
      out.subdivisionLabel = subdivisionLabel(to.pattern.subdivision, to.pattern.swing);
    }
  } else if (pending.from.grooveKey !== pending.to.grooveKey) {
    out.grooveKey = pending.to.grooveKey;
  }
  return out;
}

export function hasSoundPending(p: SoundPending): boolean {
  return p.mode !== undefined || p.count !== undefined || p.subdivisionLabel !== undefined || p.grooveKey !== undefined;
}
