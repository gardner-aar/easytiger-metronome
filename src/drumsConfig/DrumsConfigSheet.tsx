import { DRUM_GROOVES, DRUM_GROOVE_ORDER, type DrumGrooveKey } from '../audio/drumGrooves';
import { SelectList } from '../components/SelectList';

interface DrumsConfigSheetProps {
  grooveKey: DrumGrooveKey;
  onChange: (grooveKey: DrumGrooveKey) => void;
}

export function DrumsConfigSheet({ grooveKey, onChange }: DrumsConfigSheetProps) {
  const items = DRUM_GROOVE_ORDER.map((key) => ({ value: key, label: DRUM_GROOVES[key].label }));
  return <SelectList items={items} selected={grooveKey} onSelect={onChange} />;
}
