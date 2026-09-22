import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, KeyboardEvent as ReactKeyboardEvent } from 'react';
import { CheckIcon } from '../components/icons';
import type { StartStopSide } from '../persistence/appState';
import { MAX_BPM, MIN_BPM } from './constants';
import { evaluateKeypadCommit } from './keypadLogic';
import './BpmKeypadRow.css';

const TOAST_DURATION_MS = 2500;

interface BpmKeypadRowProps {
  bpm: number;
  onCommit: (bpm: number) => void;
  onCancel: () => void;
  // Which side the real BPM number sits on in BpmStepperRow below (Settings
  // > Start/Stop Location) -- the connector arrow has to track it, not
  // assume a fixed side. See BpmKeypadRow.css's own comment on the arrow.
  startStopSide: StartStopSide;
}

// Replaces PatternControlsRow in its own slot (MainScreen.tsx) while BPM
// entry is active -- see docs/Features.md's "BPM Entry Row" section for the
// full design rationale (this replaced the old BPMKeypadSheet bottom-sheet
// custom digit grid, in favor of the phone's own native numeric keyboard,
// the same idea AppNamesModal.tsx already proved out for the App Name
// Candidates editor). Renders inline, in the normal document flow -- NOT an
// overlay/modal -- so it needs no backdrop and never blocks the rest of the
// screen (the dial, steppers, Play, Tap all stay live while it's open; see
// this feature's plan for why that's a deliberate choice, not an oversight).
export function BpmKeypadRow({ bpm, onCommit, onCancel, startStopSide }: BpmKeypadRowProps) {
  // Prefilled with the current BPM and selected on mount (see the effect
  // below) -- unlike the old custom grid, which always opened empty (it had
  // no way to represent "prefilled", just a rolling digit buffer). A real
  // input can, so typing immediately replaces the value.
  const [value, setValue] = useState(String(bpm));
  const [toast, setToast] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // iOS may not honor a focus() made outside the tap's own call stack -- if
  // not, tapping the field still works. Same caveat as AppNamesModal.tsx.
  useEffect(() => {
    inputRef.current?.focus();
    inputRef.current?.select();
  }, []);

  useEffect(() => {
    return () => {
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    };
  }, []);

  // Single source of truth for both the live Done-disabled check below and
  // the actual commit path, so the two can never disagree about what counts
  // as valid -- same function BPMKeypadSheet used, unchanged: 'cancel' for
  // an empty field (Done treats this as disabled, but Enter/commit on an
  // empty field still closes without changing BPM, matching the old
  // documented behavior), 'accept' in [MIN_BPM, MAX_BPM], 'invalid' otherwise.
  const result = evaluateKeypadCommit(value, MIN_BPM, MAX_BPM);
  const canCommit = result.kind === 'accept';

  function showInvalidToast() {
    setToast(`Invalid BPM. Use ${MIN_BPM}-${MAX_BPM}.`);
    if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
    toastTimerRef.current = setTimeout(() => setToast(null), TOAST_DURATION_MS);
  }

  function handleCommit() {
    if (result.kind === 'accept') {
      onCommit(result.bpm);
    } else if (result.kind === 'cancel') {
      onCancel();
    } else {
      // Digits are deliberately NOT cleared here -- same as the old sheet,
      // so the user can see and correct exactly what they typed.
      showInvalidToast();
    }
  }

  function handleChange(e: ChangeEvent<HTMLInputElement>) {
    // Defensive, not load-bearing: inputMode="numeric" + pattern="[0-9]*"
    // already gives a digits-only native keypad, but pattern alone doesn't
    // block a paste of non-digit text.
    setValue(e.target.value.replace(/[^0-9]/g, '').slice(0, 3));
  }

  function handleKeyDown(e: ReactKeyboardEvent<HTMLInputElement>) {
    // The on-screen digits-only keyboard usually has no Return/Go key of
    // its own (unlike the full QWERTY keyboard) -- this covers a hardware
    // keyboard or the rare platform that does show one, and doubles as the
    // Done button's keyboard equivalent. enterKeyHint="done" on the input
    // labels it accordingly wherever the platform does show one.
    if (e.key === 'Enter') {
      e.preventDefault();
      handleCommit();
    } else if (e.key === 'Escape') {
      onCancel();
    }
  }

  const connectorClassName =
    startStopSide === 'left'
      ? 'bpm-keypad-row__connector bpm-keypad-row__connector--start-left'
      : 'bpm-keypad-row__connector';

  return (
    <div className="bpm-keypad-row">
      <div className="bpm-keypad-row__field-wrap">
        <span className="bpm-keypad-row__label">BPM</span>
        <input
          ref={inputRef}
          className="bpm-keypad-row__input"
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          enterKeyHint="done"
          value={value}
          onChange={handleChange}
          onKeyDown={handleKeyDown}
          aria-label={`BPM, ${MIN_BPM} to ${MAX_BPM}`}
        />
        <span className="bpm-keypad-row__range">
          [{MIN_BPM}-{MAX_BPM}]
        </span>
      </div>

      <button type="button" className="bpm-keypad-row__cancel" onClick={onCancel}>
        Cancel
      </button>

      <button
        type="button"
        className="bpm-keypad-row__done"
        onClick={handleCommit}
        disabled={!canCommit}
        aria-label="Set BPM"
      >
        <CheckIcon className="bpm-keypad-row__done-icon" />
      </button>

      {/* Points down at the real BPM number in BpmStepperRow directly below
          -- see BpmKeypadRow.css's own comment on why this needs no JS
          measurement, just a startStopSide-aware CSS position. */}
      <span className={connectorClassName} aria-hidden="true" />

      {toast && <div className="bpm-keypad-row__toast">{toast}</div>}
    </div>
  );
}
