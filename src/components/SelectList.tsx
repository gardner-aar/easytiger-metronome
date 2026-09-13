import { CheckIcon } from './icons';
import { QueuedBadge } from './QueuedBadge';
import './pendingPulse.css';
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
  // The value the scheduler is still waiting to apply, if any -- undefined
  // (not just omitted) means "nothing pending on this list at all," so a
  // list with a legitimately falsy value (e.g. `null` for Count/Subdivision
  // "off") never gets misread as pending by default.
  pendingValue?: T;
}

// Single-select list of rows with a checkmark on the active row -- shared by
// the Drum Groove picker and the Click Config Sheet's Count/Subdivision
// pickers so all three look and behave identically. The row matching
// `pendingValue` pulses and floats a one-shot "Queued" badge (see
// pendingPulse.css/QueuedBadge.tsx) until the caller stops passing it in,
// i.e. until the scheduler actually applies the change.
export function SelectList<T>({ items, selected, onSelect, className, pendingValue }: SelectListProps<T>) {
  return (
    <ul className={className ? `select-list ${className}` : 'select-list'}>
      {items.map((item) => {
        const isSelected = item.value === selected;
        const isPending = pendingValue !== undefined && item.value === pendingValue;
        const rowClassName =
          (isSelected ? 'select-list__row select-list__row--selected' : 'select-list__row') +
          (isPending ? ' pending-pulse' : '');
        return (
          <li key={String(item.value)}>
            <button type="button" className={rowClassName} onClick={() => onSelect(item.value)}>
              <span>{item.label}</span>
              {isSelected && <CheckIcon className="select-list__check" />}
              <QueuedBadge active={isPending} />
            </button>
          </li>
        );
      })}
    </ul>
  );
}
