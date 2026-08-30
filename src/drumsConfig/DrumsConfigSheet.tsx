import { DRUM_GROOVES, DRUM_GROOVE_ORDER, type DrumGrooveKey } from '../audio/drumGrooves';
import { CheckIcon } from '../components/icons';
import './DrumsConfigSheet.css';

interface DrumsConfigSheetProps {
  grooveKey: DrumGrooveKey;
  onChange: (grooveKey: DrumGrooveKey) => void;
}

export function DrumsConfigSheet({ grooveKey, onChange }: DrumsConfigSheetProps) {
  return (
    <ul className="drums-config__list">
      {DRUM_GROOVE_ORDER.map((key) => {
        const groove = DRUM_GROOVES[key];
        const isSelected = key === grooveKey;
        return (
          <li key={key}>
            <button
              type="button"
              className={isSelected ? 'drums-config__row drums-config__row--selected' : 'drums-config__row'}
              onClick={() => onChange(key)}
            >
              <span>{groove.label}</span>
              {isSelected && <CheckIcon className="drums-config__check" />}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
