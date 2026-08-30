import { useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { CheckIcon } from '../components/icons';
import { Sheet } from '../sheet/Sheet';
import { MAX_BPM, MIN_BPM } from './constants';
import { appendDigit, evaluateKeypadCommit, formatKeypadDisplay } from './keypadLogic';
import './BPMKeypadSheet.css';

const TOAST_DURATION_MS = 2500;

const KEY_ROWS: readonly (readonly string[])[] = [
  ['1', '2', '3'],
  ['4', '5', '6'],
  ['7', '8', '9'],
  ['clear', '0', 'check'],
];

interface BPMKeypadSheetProps {
  isOpen: boolean;
  onClose: () => void;
  onCommit: (bpm: number) => void;
}

// See docs/Features.md "BPM Keypad Sheet" -- the pointer-event handling
// here is deliberate, not incidental: digit keys and Clear fire on
// pointerdown (immediate response, preventDefault suppresses the trailing
// synthetic click/focus/scroll). The check key fires on pointerup instead,
// with its pointerdown handler doing nothing but preventDefault -- if
// commit fired on pointerdown, the sheet would unmount out from under the
// still-down finger and the subsequent up/click would punch through to
// whatever's now underneath (the transport buttons). Do not "simplify"
// this to onClick.
export function BPMKeypadSheet({ isOpen, onClose, onCommit }: BPMKeypadSheetProps) {
  const [digits, setDigits] = useState('');
  const [toast, setToast] = useState<string | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (isOpen) {
      setDigits('');
      setToast(null);
    }
  }, [isOpen]);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  function showInvalidToast() {
    setToast('Invalid BPM. Use 40-240.');
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), TOAST_DURATION_MS);
  }

  function handleDigitPointerDown(e: ReactPointerEvent<HTMLButtonElement>, digit: string) {
    e.preventDefault();
    setDigits((prev) => appendDigit(prev, digit));
  }

  function handleClearPointerDown(e: ReactPointerEvent<HTMLButtonElement>) {
    e.preventDefault();
    setDigits('');
  }

  function handleCheckPointerDown(e: ReactPointerEvent<HTMLButtonElement>) {
    e.preventDefault();
  }

  function handleCheckPointerUp() {
    const result = evaluateKeypadCommit(digits, MIN_BPM, MAX_BPM);
    if (result.kind === 'cancel') {
      onClose();
    } else if (result.kind === 'accept') {
      onCommit(result.bpm);
      onClose();
    } else {
      showInvalidToast();
    }
  }

  return (
    <Sheet isOpen={isOpen} onClose={onClose} showControls={false}>
      <div className="bpm-keypad">
        <div className="bpm-keypad__label-row">
          <span className="bpm-keypad__label">BPM</span>
          <span className="bpm-keypad__range">
            [{MIN_BPM}-{MAX_BPM}]
          </span>
        </div>

        <div className="bpm-keypad__display">{formatKeypadDisplay(digits)}</div>

        <div className="bpm-keypad__grid">
          {KEY_ROWS.flat().map((key) => {
            if (key === 'clear') {
              return (
                <button
                  key={key}
                  type="button"
                  className="bpm-keypad__key bpm-keypad__key--clear"
                  onPointerDown={handleClearPointerDown}
                >
                  Clear
                </button>
              );
            }
            if (key === 'check') {
              return (
                <button
                  key={key}
                  type="button"
                  className="bpm-keypad__key bpm-keypad__key--check"
                  aria-label="Set BPM"
                  onPointerDown={handleCheckPointerDown}
                  onPointerUp={handleCheckPointerUp}
                >
                  <CheckIcon className="bpm-keypad__check-icon" />
                </button>
              );
            }
            return (
              <button
                key={key}
                type="button"
                className="bpm-keypad__key"
                onPointerDown={(e) => handleDigitPointerDown(e, key)}
              >
                {key}
              </button>
            );
          })}
        </div>

        {toast && <div className="bpm-keypad__toast">{toast}</div>}
      </div>
    </Sheet>
  );
}
