import { useCallback } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import type { CountValue, SubdivisionValue } from '../audio/scheduler';
import './CountSubdivisionGrid.css';

const COUNT_VALUES: readonly CountValue[] = [null, 2, 3, 4];
const SUBDIVISION_VALUES: readonly SubdivisionValue[] = [null, 2, 3, 4];

function displayCount(value: CountValue): string {
  return value === null ? '-' : String(value);
}

function displaySubdivision(value: SubdivisionValue, swing: boolean): string {
  const swung = swing && (value === 2 || value === 4);
  return `@${value === null ? '-' : value}${swung ? 's' : ''}`;
}

interface CountSubdivisionGridProps {
  count: CountValue;
  subdivision: SubdivisionValue;
  swing: boolean;
  onSelect: (count: CountValue, subdivision: SubdivisionValue) => void;
}

export function CountSubdivisionGrid({ count, subdivision, swing, onSelect }: CountSubdivisionGridProps) {
  const selectFromPoint = useCallback(
    (x: number, y: number) => {
      const el = document.elementFromPoint(x, y)?.closest<HTMLElement>('[data-count][data-sub]');
      if (!el) return;
      const cellCount = parseCellValue(el.dataset.count);
      const cellSub = parseCellValue(el.dataset.sub);
      onSelect(cellCount, cellSub);
    },
    [onSelect],
  );

  const onGridPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      // Only claim the pointer for cells, not header buttons -- capturing
      // unconditionally here was swallowing the headers' own click events.
      if (!(e.target as HTMLElement).closest('[data-count][data-sub]')) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      selectFromPoint(e.clientX, e.clientY);
    },
    [selectFromPoint],
  );

  const onGridPointerMove = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (e.buttons === 0) return;
      selectFromPoint(e.clientX, e.clientY);
    },
    [selectFromPoint],
  );

  const offCountIndex = COUNT_VALUES.indexOf(null);
  const selectedCountIndex = COUNT_VALUES.indexOf(count);
  const fillLo = Math.min(offCountIndex, selectedCountIndex);
  const fillHi = Math.max(offCountIndex, selectedCountIndex);

  return (
    <div className="csg" onPointerDown={onGridPointerDown} onPointerMove={onGridPointerMove}>
      <div className="csg__corner">Count:</div>
      {COUNT_VALUES.map((colVal) => (
        <button
          key={`col-${colVal ?? 'off'}`}
          type="button"
          className={colVal === count ? 'csg__col-header csg__col-header--active' : 'csg__col-header'}
          onClick={() => onSelect(colVal, subdivision)}
        >
          {displayCount(colVal)}
        </button>
      ))}

      {SUBDIVISION_VALUES.map((rowVal) => (
        <FragmentRow
          key={`row-${rowVal ?? 'off'}`}
          rowVal={rowVal}
          count={count}
          subdivision={subdivision}
          swing={swing}
          fillLo={fillLo}
          fillHi={fillHi}
          onSelect={onSelect}
        />
      ))}
    </div>
  );
}

function parseCellValue(raw: string | undefined): CountValue {
  if (!raw || raw === 'off') return null;
  return Number(raw) as 2 | 3 | 4;
}

interface FragmentRowProps {
  rowVal: SubdivisionValue;
  count: CountValue;
  subdivision: SubdivisionValue;
  swing: boolean;
  fillLo: number;
  fillHi: number;
  onSelect: (count: CountValue, subdivision: SubdivisionValue) => void;
}

function FragmentRow({ rowVal, count, subdivision, swing, fillLo, fillHi, onSelect }: FragmentRowProps) {
  const isActiveRow = rowVal === subdivision;

  return (
    <>
      <button
        type="button"
        className={isActiveRow ? 'csg__row-header csg__row-header--active' : 'csg__row-header'}
        onClick={() => onSelect(count, rowVal)}
      >
        {displaySubdivision(rowVal, swing)}
      </button>

      {COUNT_VALUES.map((colVal, colIndex) => {
        const isOff = colVal === null || rowVal === null;
        const isSelected = colVal === count && rowVal === subdivision;
        const isRowFill = isActiveRow && !isSelected && colIndex >= fillLo && colIndex <= fillHi;
        const dotCount = rowVal ?? 0;
        // Swing only actually changes timing for @2/@4 (scheduler.ts), so
        // only those rows show the long-short 2:1 ratio; @3 stays even dots
        // regardless of the swing toggle.
        const showSwingRatio = swing && (rowVal === 2 || rowVal === 4);

        return (
          <div
            key={`cell-${colVal ?? 'off'}-${rowVal ?? 'off'}`}
            data-count={colVal ?? 'off'}
            data-sub={rowVal ?? 'off'}
            className={cellClassName(isOff, isSelected, isRowFill)}
            onClick={() => onSelect(colVal, rowVal)}
          >
            {dotCount > 0 && (
              <div className={`csg__dots csg__dots--${dotCount}`}>
                {Array.from({ length: dotCount }).map((_, i) => (
                  <span
                    key={i}
                    className={
                      showSwingRatio ? `csg__dot csg__dot--${i % 2 === 0 ? 'long' : 'short'}` : 'csg__dot'
                    }
                  />
                ))}
              </div>
            )}
          </div>
        );
      })}
    </>
  );
}

function cellClassName(isOff: boolean, isSelected: boolean, isRowFill: boolean): string {
  let className = 'csg__cell';
  if (isOff) className += ' csg__cell--off';
  if (isRowFill) className += ' csg__cell--fill';
  if (isSelected) className += ' csg__cell--selected';
  return className;
}
