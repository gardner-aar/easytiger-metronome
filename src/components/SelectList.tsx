import { CheckIcon } from './icons';
import './SelectList.css';

export interface SelectListItem<T> {
  value: T;
  label: string;
}

interface SelectListProps<T> {
  items: readonly SelectListItem<T>[];
  selected: T;
  onSelect: (value: T) => void;
  className?: string;
}

// Single-select list of rows with a checkmark on the active row -- shared by
// the Drum Groove picker and the Click Config Sheet's Count/Subdivision
// pickers so all three look and behave identically.
export function SelectList<T>({ items, selected, onSelect, className }: SelectListProps<T>) {
  return (
    <ul className={className ? `select-list ${className}` : 'select-list'}>
      {items.map((item) => {
        const isSelected = item.value === selected;
        return (
          <li key={String(item.value)}>
            <button
              type="button"
              className={isSelected ? 'select-list__row select-list__row--selected' : 'select-list__row'}
              onClick={() => onSelect(item.value)}
            >
              <span>{item.label}</span>
              {isSelected && <CheckIcon className="select-list__check" />}
            </button>
          </li>
        );
      })}
    </ul>
  );
}
