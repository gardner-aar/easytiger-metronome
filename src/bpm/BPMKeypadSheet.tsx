import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent, RefObject } from 'react';
import { BackspaceIcon, CheckIcon, CloseIcon } from '../components/icons';
import { Sheet } from '../sheet/Sheet';
import { SheetHeader } from '../sheet/SheetHeader';
import { MAX_BPM, MIN_BPM } from './constants';
import {
  appendDigit,
  backspaceDigit,
  evaluateKeypadCommit,
  formatKeypadDisplay,
  keypadStatus,
} from './keypadLogic';
import { isPhoneLandscape } from '../mainScreen/layout';
import './BPMKeypadSheet.css';

const DIGIT_KEYS = ['1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

interface BPMKeypadSheetProps {
  isOpen: boolean;
  // Shown as "Now N" under the entry, since the open sheet covers the main
  // screen's own BPM number.
  currentBpm: number;
  // The main screen's BPM number button (the control that opened the
  // sheet). On open, the sheet grows a bottom spacer so its entry display
  // lands on that same row: the keypad sits higher than its natural
  // position (bottom rows easier to reach one-handed) and the finger that
  // just tapped the number is right above the 1-2-3 row. Aligning the 1-2-3
  // row itself with the number (tried 2026-09-22) put the sheet too high.
  anchorRef: RefObject<HTMLElement | null>;
  // Digits already typed when it opens: a digit key pressed on the main
  // screen opens the keypad with that digit in (docs/keyboard-shortcuts-spec.md).
  // Never the current BPM -- the sheet always opens without it.
  initialDigits?: string;
  onClose: () => void;
  onCommit: (bpm: number) => void;
}

// See docs/Features.md "BPM Keypad Sheet" -- the pointer-event handling
// here is deliberate, not incidental: digit keys, Clear and Backspace fire on
// pointerdown (immediate response, preventDefault suppresses the trailing
// synthetic click/focus/scroll). The header's check (commit) key fires on
// pointerup instead, with its pointerdown handler doing nothing but preventDefault -- if commit fired on
// pointerdown, the sheet would unmount out from under the still-down finger
// and the subsequent up/click would punch through to whatever's now
// underneath (the transport buttons). Do not "simplify" this to onClick.
export function BPMKeypadSheet({
  isOpen,
  currentBpm,
  anchorRef,
  initialDigits = '',
  onClose,
  onCommit,
}: BPMKeypadSheetProps) {
  const [digits, setDigitsState] = useState('');
  // Mirror of `digits`, written at the same call site as the state (never
  // via an effect) so commit() always sees the latest entry -- even a
  // hardware-keyboard Enter that lands in the same tick as the last digit,
  // before React has re-rendered.
  const digitsRef = useRef('');
  function updateDigits(next: (prev: string) => string) {
    digitsRef.current = next(digitsRef.current);
    setDigitsState(digitsRef.current);
  }
  // Bumped on a rejected check press; used as the display's key so each
  // rejection remounts it and replays the shake animation.
  const [rejectCount, setRejectCount] = useState(0);

  // When it opened, on the events' own clock (performance.now()). A digit
  // key on the main screen opens this sheet, and with a real keypress React
  // commits -- and the listener below attaches -- before that same event
  // has finished dispatching, so the listener would receive it too and
  // type the digit a second time (seen in Safari and Chrome on macOS;
  // script-dispatched test events don't reproduce it). Anything that
  // happened before opening isn't for this sheet.
  const openedAtRef = useRef(0);

  useEffect(() => {
    if (isOpen) {
      openedAtRef.current = performance.now();
      digitsRef.current = initialDigits;
      setDigitsState(initialDigits);
      setRejectCount(0);
    }
    // Only on opening: initialDigits describes how it was opened.
  }, [isOpen]);

  const displayRef = useRef<HTMLDivElement | null>(null);
  const [anchorSpacer, setAnchorSpacer] = useState(0);
  const anchorSpacerRef = useRef(0);

  // Measured in a layout effect so the corrected spacer is in place before
  // the first painted frame of the slide-up. Positions are converted to the
  // sheet's resting (fully open) layout by removing the panel's current
  // translateY, so it doesn't matter where the slide-in transition is. The
  // spacer is clamped so the panel never exceeds its max-height (which
  // would make the keypad scroll) and never goes negative (e.g. a wide,
  // short desktop window where the number sits below the natural keypad).
  useLayoutEffect(() => {
    if (!isOpen) return;
    // Phone landscape: the display sits beside the keys in a side panel
    // (BPMKeypadSheet.css), so there's no row to line up with.
    if (isPhoneLandscape()) {
      anchorSpacerRef.current = 0;
      setAnchorSpacer(0);
      return;
    }
    const anchor = anchorRef.current;
    const target = displayRef.current;
    const panel = target?.closest<HTMLElement>('.sheet-overlay__panel');
    const overlay = target?.closest<HTMLElement>('.sheet-overlay');
    if (!anchor || !target || !panel || !overlay) return;
    const panelRect = panel.getBoundingClientRect();
    const translate = panelRect.bottom - overlay.getBoundingClientRect().bottom;
    const targetRect = target.getBoundingClientRect();
    const targetCenter = targetRect.top + targetRect.height / 2 - translate;
    const anchorRect = anchor.getBoundingClientRect();
    const anchorCenter = anchorRect.top + anchorRect.height / 2;
    const current = anchorSpacerRef.current;
    const maxHeight = parseFloat(getComputedStyle(panel).maxHeight);
    const room = Number.isFinite(maxHeight) ? maxHeight - (panelRect.height - current) : Infinity;
    const next = Math.round(Math.max(0, Math.min(current + targetCenter - anchorCenter, room)));
    anchorSpacerRef.current = next;
    setAnchorSpacer(next);
  }, [isOpen, anchorRef]);

  const status = keypadStatus(digits, MIN_BPM, MAX_BPM);
  const cells = formatKeypadDisplay(digits);

  function commit() {
    const result = evaluateKeypadCommit(digitsRef.current, MIN_BPM, MAX_BPM);
    if (result.kind === 'cancel') {
      onClose();
    } else if (result.kind === 'accept') {
      onCommit(result.bpm);
      onClose();
    } else {
      setRejectCount((n) => n + 1);
    }
  }

  // Hardware keyboard (iPad keyboards, desktop). commit() goes through a
  // ref so the listener doesn't need re-subscribing on every keystroke.
  const commitRef = useRef(commit);
  useEffect(() => {
    commitRef.current = commit;
  });
  useEffect(() => {
    if (!isOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.timeStamp < openedAtRef.current) return;
      if (/^[0-9]$/.test(e.key)) {
        updateDigits((prev) => appendDigit(prev, e.key));
      } else if (e.key === 'Backspace') {
        updateDigits(backspaceDigit);
      } else if (e.key === 'Delete') {
        updateDigits(() => '');
      } else if (e.key === 'Enter') {
        commitRef.current();
      } else if (e.key === 'Escape') {
        onClose();
      } else {
        return;
      }
      e.preventDefault();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, onClose]);

  function handleDigitPointerDown(e: ReactPointerEvent<HTMLButtonElement>, digit: string) {
    e.preventDefault();
    updateDigits((prev) => appendDigit(prev, digit));
  }

  function handleClearPointerDown(e: ReactPointerEvent<HTMLButtonElement>) {
    e.preventDefault();
    updateDigits(() => '');
  }

  function handleBackspacePointerDown(e: ReactPointerEvent<HTMLButtonElement>) {
    e.preventDefault();
    updateDigits(backspaceDigit);
  }

  function handleCheckPointerDown(e: ReactPointerEvent<HTMLButtonElement>) {
    e.preventDefault();
  }

  const checkClass = status === 'valid' ? ' bpm-keypad__check--ready' : '';

  return (
    <Sheet isOpen={isOpen} onClose={onClose} panelClassName="bpm-keypad-panel">
      {(headerSlot) => (
        <div className={`bpm-keypad bpm-keypad--${status}`} style={{ paddingBottom: anchorSpacer }}>
          <SheetHeader
            headerSlot={headerSlot}
            title="Set BPM"
            left={
              <button type="button" className="sheet-header__btn" onClick={onClose} aria-label="Cancel">
                <CloseIcon className="sheet-header__icon" />
              </button>
            }
            right={
              <button
                type="button"
                className={`sheet-header__btn bpm-keypad__check${checkClass}`}
                aria-label="Set BPM"
                onPointerDown={handleCheckPointerDown}
                onPointerUp={commit}
              >
                <CheckIcon className="sheet-header__icon" />
              </button>
            }
          />

          <div
            key={rejectCount}
            ref={displayRef}
            className={rejectCount > 0 ? 'bpm-keypad__display bpm-keypad__display--reject' : 'bpm-keypad__display'}
            aria-live="polite"
          >
            {cells.map((cell, i) => (
              <span key={i} className={cell.typed ? 'bpm-keypad__cell bpm-keypad__cell--typed' : 'bpm-keypad__cell'}>
                {cell.char}
              </span>
            ))}
          </div>

          <div className="bpm-keypad__hint-row">
            <span>Now {currentBpm}</span>
            <span className="bpm-keypad__range">
              {status === 'invalid' ? `Out of range · ${MIN_BPM}–${MAX_BPM}` : `${MIN_BPM}–${MAX_BPM}`}
            </span>
          </div>

          <div className="bpm-keypad__grid">
            {DIGIT_KEYS.map((key) => (
              <button
                key={key}
                type="button"
                className="bpm-keypad__key"
                onPointerDown={(e) => handleDigitPointerDown(e, key)}
              >
                {key}
              </button>
            ))}
            {/* Clear bottom-left (as on a calculator), ⌫ bottom-right (as on
                the iOS number pad); commit lives only in the header. */}
            <button
              type="button"
              className="bpm-keypad__key bpm-keypad__key--function"
              onPointerDown={handleClearPointerDown}
            >
              Clear
            </button>
            <button type="button" className="bpm-keypad__key" onPointerDown={(e) => handleDigitPointerDown(e, '0')}>
              0
            </button>
            <button
              type="button"
              className="bpm-keypad__key bpm-keypad__key--function"
              aria-label="Delete digit"
              onPointerDown={handleBackspacePointerDown}
            >
              <BackspaceIcon className="bpm-keypad__key-icon" />
            </button>
          </div>
        </div>
      )}
    </Sheet>
  );
}
