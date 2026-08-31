import { useCallback, useEffect, useRef } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { getAudioContext } from '../audio/audioEngine';
import type { CountValue, MetronomeScheduler, SubdivisionValue } from '../audio/scheduler';
import './CountSubdivisionGrid.css';

const COUNT_VALUES: readonly CountValue[] = [null, 2, 3, 4];
const SUBDIVISION_VALUES: readonly SubdivisionValue[] = [null, 2, 3, 4];

// How long a border/dot flash stays visibly lit after its click fires,
// capped by a fraction of the gap to the *next* click so flashes never
// visibly overlap at fast tempos/subdivisions.
const FLASH_MAX_SEC = 0.1;
const FLASH_GAP_FRACTION = 0.55;

function displayCount(value: CountValue): string {
  return value === null ? '-' : String(value);
}

function displaySubdivision(value: SubdivisionValue, swing: boolean): string {
  const swung = swing && (value === 2 || value === 4);
  return `@${value === null ? '-' : value}${swung ? 's' : ''}`;
}

// The item most recently at-or-before `now`, i.e. whichever click most
// recently fired -- same "current" definition PendulumAnimation uses.
function mostRecent<T extends { time: number }>(items: readonly T[], now: number): T | null {
  let best: T | null = null;
  for (const item of items) {
    if (item.time <= now && (!best || item.time > best.time)) best = item;
  }
  return best;
}

function nextAfter<T extends { time: number }>(items: readonly T[], afterTime: number): T | null {
  let best: T | null = null;
  for (const item of items) {
    if (item.time > afterTime && (!best || item.time < best.time)) best = item;
  }
  return best;
}

function isFlashActive(sinceTime: number, nextTime: number | undefined, now: number): boolean {
  const gap = nextTime !== undefined ? nextTime - sinceTime : Infinity;
  const duration = Math.min(FLASH_MAX_SEC, gap * FLASH_GAP_FRACTION);
  return now - sinceTime < duration;
}

interface CountSubdivisionGridProps {
  count: CountValue;
  subdivision: SubdivisionValue;
  swing: boolean;
  onSelect: (count: CountValue, subdivision: SubdivisionValue) => void;
  isPlaying: boolean;
  getScheduler: () => MetronomeScheduler;
}

export function CountSubdivisionGrid({
  count,
  subdivision,
  swing,
  onSelect,
  isPlaying,
  getScheduler,
}: CountSubdivisionGridProps) {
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

  // Per docs request: only animate once Count or Subdivision is actually
  // set to something (2+) -- the plain "-@- " single-click state has
  // nothing meaningful to light up cell-by-cell.
  const animationEnabled = isPlaying && (count !== null || subdivision !== null);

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
          animationEnabled={animationEnabled}
          getScheduler={getScheduler}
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
  animationEnabled: boolean;
  getScheduler: () => MetronomeScheduler;
}

function FragmentRow({
  rowVal,
  count,
  subdivision,
  swing,
  fillLo,
  fillHi,
  onSelect,
  animationEnabled,
  getScheduler,
}: FragmentRowProps) {
  const isActiveRow = rowVal === subdivision;
  // Per column (0..3, matching COUNT_VALUES) rather than a single fixed
  // cell -- the live highlight moves across the row's fill+selected cells
  // as the beat/count position advances, landing on a different column
  // each beat (column index = countPosition - 1; see FragmentRow's effect
  // below), not just sitting on the statically-selected cell.
  const cellRefs = useRef<(HTMLDivElement | null)[]>([]);
  const dotRefs = useRef<(HTMLSpanElement | null)[][]>([[], [], [], []]);

  // Reads the audio clock directly every frame and writes classes straight
  // to the DOM, per CLAUDE.md's animation-sync rule -- never modeled as
  // React state, so a fast tempo/subdivision can't force re-renders here.
  useEffect(() => {
    const shouldAnimate = isActiveRow && animationEnabled;

    function clearAll() {
      for (const cell of cellRefs.current) cell?.classList.remove('csg__cell--pulse');
      for (const column of dotRefs.current) {
        for (const dot of column) dot?.classList.remove('csg__dot--active');
      }
    }

    if (!shouldAnimate) {
      // Also covers the transition away from this row/config -- without
      // this, whatever cell/dot was mid-flash at the moment Count or
      // Subdivision changed would stay stuck lit forever.
      clearAll();
      return;
    }

    let rafId: number;

    function frame() {
      const scheduler = getScheduler();
      const now = getAudioContext().currentTime;

      const lastBeat = mostRecent(scheduler.getRecentBeats(), now);
      const nextBeat = lastBeat ? nextAfter(scheduler.getRecentBeats(), lastBeat.time) : null;
      const beatFlashing = lastBeat !== null && isFlashActive(lastBeat.time, nextBeat?.time, now);
      // 1-indexed countPosition -> 0-indexed column; column 0 (the "-"
      // dash column) doubles as "count position 1" when Count is off, so
      // there's always a current column to land on even without Count set.
      const currentColumn = lastBeat === null ? -1 : lastBeat.countPosition === null ? 0 : lastBeat.countPosition - 1;

      cellRefs.current.forEach((cell, i) => {
        cell?.classList.toggle('csg__cell--pulse', beatFlashing && i === currentColumn);
      });

      const lastSlice = mostRecent(scheduler.getRecentSlices(), now);
      const nextSlice = lastSlice ? nextAfter(scheduler.getRecentSlices(), lastSlice.time) : null;
      const dotFlashing = lastSlice !== null && isFlashActive(lastSlice.time, nextSlice?.time, now);
      const activeDotIndex = dotFlashing ? lastSlice!.subIndex : -1;

      dotRefs.current.forEach((column, colIndex) => {
        column.forEach((dot, dotIndex) => {
          dot?.classList.toggle('csg__dot--active', colIndex === currentColumn && dotIndex === activeDotIndex);
        });
      });

      rafId = requestAnimationFrame(frame);
    }

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      clearAll();
    };
  }, [isActiveRow, animationEnabled, getScheduler]);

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
            ref={(el) => { cellRefs.current[colIndex] = el; }}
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
                    ref={(el) => { dotRefs.current[colIndex][i] = el; }}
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
