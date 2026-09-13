import { DRUM_GROOVES, DRUM_GROOVE_ORDER, type DrumGrooveKey } from '../audio/drumGrooves';
import type { PendingTransition } from '../audio/scheduler';
import { SelectList } from '../components/SelectList';

interface DrumsConfigSheetProps {
  grooveKey: DrumGrooveKey;
  onChange: (grooveKey: DrumGrooveKey) => void;
  // The scheduler's current queued change, if any -- see
  // usePendingTransition.ts. Only relevant here while it targets Drums mode.
  pending: PendingTransition | null;
}

export function DrumsConfigSheet({ grooveKey, onChange, pending }: DrumsConfigSheetProps) {
  const items = DRUM_GROOVE_ORDER.map((key) => ({ value: key, label: DRUM_GROOVES[key].label }));
  const pendingGroove = pending && pending.to.soundMode === 'drums' ? pending : null;
  const pendingGrooveKey =
    pendingGroove && pendingGroove.from.grooveKey !== pendingGroove.to.grooveKey ? pendingGroove.to.grooveKey : undefined;
  return <SelectList items={items} selected={grooveKey} onSelect={onChange} pendingValue={pendingGrooveKey} />;
}
