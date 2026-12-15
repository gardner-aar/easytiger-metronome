import '../components/pendingPulse.css';
import './pickerSheets.css';

export interface Chip<T> {
  value: T;
  label: string;
  // Read by screen readers instead of a terse label ("Off", "2S").
  ariaLabel?: string;
}

interface ChipRowProps<T> {
  label: string;
  chips: readonly Chip<T>[];
  selected: T;
  onSelect: (value: T) => void;
  // The value the scheduler is still waiting to apply (soundPending.ts), if
  // any; undefined = nothing pending here (null is a real value: Count off).
  pendingValue?: T;
  // Greyed, but still choosable: the setting has no effect right now (Flash
  // Downbeat with Count off).
  dimmed?: boolean;
  // Wrap into this many equal columns instead of one row, for labels too long
  // for one (Click Sound's "Woodblock" on an iPhone SE).
  columns?: number;
}

// A segmented control for the Visual and Sound sheets: every option visible,
// one tap to pick. The pending one pulses (pendingPulse.css) until the change
// lands on the beat. data-kbd-grid: ← / → move between chips in Settings-style
// keyboard navigation (useSettingsKeyboardNav.ts).
export function ChipRow<T>({ label, chips, selected, onSelect, pendingValue, dimmed = false, columns }: ChipRowProps<T>) {
  return (
    <div
      className={['chip-row', dimmed && 'chip-row--dimmed', columns && 'chip-row--grid'].filter(Boolean).join(' ')}
      style={columns ? { gridTemplateColumns: `repeat(${columns}, 1fr)` } : undefined}
      role="radiogroup"
      aria-label={label}
      data-kbd-grid
    >
      {chips.map((chip) => {
        const isSelected = chip.value === selected;
        const isPending = pendingValue !== undefined && chip.value === pendingValue;
        return (
          <button
            key={String(chip.value)}
            type="button"
            role="radio"
            aria-checked={isSelected}
            aria-label={chip.ariaLabel}
            className={['chip', isSelected && 'chip--selected', isPending && 'pending-pulse'].filter(Boolean).join(' ')}
            onClick={() => onSelect(chip.value)}
          >
            {chip.label}
          </button>
        );
      })}
    </div>
  );
}
