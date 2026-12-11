import { useEffect, useId, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react';
import { BackArrowIcon, CheckIcon, ChevronRightIcon, InfoIcon } from '../components/icons';
import { SheetHeader } from '../sheet/SheetHeader';
import { useTouchSliders } from './useTouchSliders';
import './SettingsSheet.css';

// The building blocks every settings-style page shares -- Settings itself and
// the main screen's Visual and Sound sheets -- so they look and behave alike.

interface LookSliderProps {
  label: string;
  value: number;
  display: string;
  range: { min: number; max: number; step: number };
  scale?: [string, string];
  disabled?: boolean;
  onChange: (value: number) => void;
}

export function LookSlider({ label, value, display, range, scale, disabled = false, onChange }: LookSliderProps) {
  return (
    <div className={disabled ? 'settings-slider-row settings-row--disabled' : 'settings-slider-row'}>
      <div className="settings-slider-row__header">
        <span>{label}</span>
        <span className="settings-slider-row__value">{display}</span>
      </div>
      {scale && (
        <div className="settings-slider-row__scale">
          <span>{scale[0]}</span>
          <span>{scale[1]}</span>
        </div>
      )}
      <input
        type="range"
        min={range.min}
        max={range.max}
        step={range.step}
        value={value}
        onChange={(e) => onChange(Number(e.target.value))}
        className="settings-slider"
        aria-label={label}
        disabled={disabled}
      />
    </div>
  );
}

export function LookToggle({
  label,
  on,
  onChange,
  disabled = false,
  note,
}: {
  label: string;
  // Plain-weight text after the label, e.g. Keyboard Shortcuts' "(Press ? for list)".
  note?: string;
  on: boolean;
  onChange: (on: boolean) => void;
  disabled?: boolean;
}) {
  return (
    <div className={disabled ? 'settings-toggle-row settings-row--disabled' : 'settings-toggle-row'}>
      <span className="settings-toggle-row__label">
        {label}
        {note && <span className="settings-toggle-row__note"> {note}</span>}
      </span>
      <button
        type="button"
        className={on ? 'settings-toggle-pill settings-toggle-pill--on' : 'settings-toggle-pill'}
        onClick={() => onChange(!on)}
        aria-pressed={on}
        aria-label={`Toggle ${label}`}
      >
        <span className="settings-toggle-knob" />
      </button>
    </div>
  );
}

// A section title with an (i) button that shows its explanation in a bubble
// under it, instead of the text always taking up the page. Closed by a tap
// anywhere else, the (i) again, or Esc.
export function InfoHeading({ title, children }: { title: string; children: ReactNode }) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const bubbleId = useId();

  useEffect(() => {
    if (!open) return;
    // Capture phase: before the tap does whatever it landed on (which it
    // still does -- e.g. a chip is picked and the bubble closes).
    function onPointerDown(e: PointerEvent) {
      if (e.target instanceof Node && wrapRef.current?.contains(e.target)) return;
      setOpen(false);
    }
    // Ahead of Settings' own Esc (back / close), which this one replaces.
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Escape') return;
      e.stopImmediatePropagation();
      setOpen(false);
    }
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open]);

  return (
    <div className="settings-info" ref={wrapRef}>
      <h3 className="settings-section-title settings-info__title">
        {title}
        <button
          type="button"
          className="settings-info__btn"
          onClick={() => setOpen(!open)}
          aria-label={`About ${title}`}
          aria-expanded={open}
          aria-controls={bubbleId}
        >
          <InfoIcon className="settings-info__icon" />
        </button>
      </h3>
      {open && (
        <p className="settings-info__bubble" id={bubbleId} role="note">
          {children}
        </p>
      )}
    </div>
  );
}

// A row that opens another page: the label, an optional current value, and a
// chevron. Inside a <ul className="settings-list">.
export function NavRow({
  label,
  value,
  title,
  onClick,
}: {
  label: string;
  value?: string;
  // A tooltip (a shortcut hint, useShortcutTitle).
  title?: string;
  onClick: () => void;
}) {
  return (
    <li>
      <button type="button" className="settings-row" title={title} onClick={onClick}>
        <span>{label}</span>
        {value === undefined ? (
          <ChevronRightIcon className="settings-row__chevron" />
        ) : (
          <span className="settings-row__trailing">
            <span className="settings-row__value">{value}</span>
            <ChevronRightIcon className="settings-row__chevron" />
          </span>
        )}
      </button>
    </li>
  );
}

interface SettingsPageShellProps {
  title: string;
  // Beside the title, outside its centering (the DEV pill on Settings).
  titleBadge?: ReactNode;
  // Settings > Advanced and the pages under it (SheetHeader's advanced look).
  advanced?: boolean;
  // Omitted on a top page -- nothing to go back to there, so the header
  // just leaves that grid cell empty (see .sheet-header's own
  // fixed-width columns in Sheet.css) rather than rendering a
  // disabled/dead button.
  onBack?: () => void;
  // Always present -- "Done" (a checkmark, not a Save button: every
  // setting already applies and persists in real time, see MainScreen.tsx's
  // own debounced-save effect) closes the whole sheet from any page.
  onDone: () => void;
  // Sheet.tsx's header slot DOM node. Portaled into rather than rendered
  // in-flow here so the header sits outside the sheet's scrollable area
  // entirely, immune to both normal scroll and iOS Safari's rubber-band
  // overscroll bounce.
  headerSlot: HTMLDivElement | null;
  // While a slider on this page is held, fade the whole sheet away except that
  // slider (SettingsSheet.css, data-peek), so a layout setting can be judged
  // against the main screen it changes. (Used by Settings > Advanced > Main
  // Layout and Spacing until they were removed 2026-10-06; kept for the next
  // such page.)
  peekOnSlide?: boolean;
  children: ReactNode;
}

export function SettingsPageShell({
  title,
  titleBadge,
  advanced,
  onBack,
  onDone,
  headerSlot,
  peekOnSlide = false,
  children,
}: SettingsPageShellProps) {
  const pageRef = useRef<HTMLDivElement | null>(null);
  useTouchSliders(pageRef);

  function onPointerDownCapture(e: ReactPointerEvent<HTMLDivElement>) {
    const page = pageRef.current;
    const row = e.target instanceof Element ? e.target.closest<HTMLElement>('.settings-slider-row') : null;
    if (!page || !row) return;
    page.dataset.peek = '';
    row.dataset.peekActive = '';
    // Ends with the touch, wherever it lifts; a touch that turns into a
    // scroll ends in pointercancel.
    const end = () => {
      delete page.dataset.peek;
      delete row.dataset.peekActive;
      window.removeEventListener('pointerup', end, true);
      window.removeEventListener('pointercancel', end, true);
    };
    window.addEventListener('pointerup', end, true);
    window.addEventListener('pointercancel', end, true);
  }

  return (
    <div
      className="settings-page"
      ref={pageRef}
      onPointerDownCapture={peekOnSlide ? onPointerDownCapture : undefined}
    >
      <SheetHeader
        headerSlot={headerSlot}
        title={
          titleBadge ? (
            <span className="sheet-header__title-text">
              {title}
              <span className="sheet-header__badge">{titleBadge}</span>
            </span>
          ) : (
            title
          )
        }
        advanced={advanced}
        eyebrow={advanced && title !== 'Advanced' ? 'Advanced' : undefined}
        left={
          onBack && (
            <button type="button" className="sheet-header__btn" onClick={onBack} aria-label="Back">
              <BackArrowIcon className="sheet-header__icon" />
            </button>
          )
        }
        right={
          <button type="button" className="sheet-header__btn" onClick={onDone} aria-label="Done">
            <CheckIcon className="sheet-header__icon" />
          </button>
        }
      />
      {children}
    </div>
  );
}
