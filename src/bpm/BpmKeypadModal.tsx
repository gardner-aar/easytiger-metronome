import { useEffect, useRef, useState } from 'react';
import type { ChangeEvent, KeyboardEvent as ReactKeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { MAX_BPM, MIN_BPM } from './constants';
import { evaluateKeypadCommit } from './keypadLogic';
import './BpmKeypadModal.css';

interface BpmKeypadModalProps {
  isOpen: boolean;
  bpm: number;
  onCommit: (bpm: number) => void;
  onClose: () => void;
}

// Numeric BPM entry (Settings > ...no, this is main-screen: tapping "Enter
// BPM" in BpmStepperRow). Second design for this feature -- the first
// (BPMKeypadSheet.tsx, a bottom sheet with a fully custom on-screen digit
// grid) was replaced by a real native-keyboard input inline in the main
// screen's own layout (BpmKeypadRow.tsx, briefly shipped 2026-09-21); that
// felt visually jarring on a real device, so this is the third: the same
// native-keyboard input, but in a top-pinned modal instead -- the same
// AppNamesModal.tsx recipe this whole feature was originally inspired by
// (top-pinned + backdrop + portaled to document.body, so a phone's native
// keyboard covering the bottom of the screen never matters). Deliberately a
// bespoke component, not sharing code with AppNamesModal yet -- there's
// only one other consumer of this pattern so far, extract a shared
// primitive once there's a real second reason to.
export function BpmKeypadModal({ isOpen, bpm, onCommit, onClose }: BpmKeypadModalProps) {
  const [value, setValue] = useState(String(bpm));
  const inputRef = useRef<HTMLInputElement | null>(null);

  // Re-seeds with the current BPM, fully selected, every time the modal
  // opens -- this component stays mounted the whole time (MainScreen.tsx
  // always renders it; only the `isOpen`-gated return below actually shows
  // anything), so its state doesn't naturally reset between opens the way a
  // fresh mount would. iOS may not honor a focus() made outside the tap's
  // own call stack -- if not, tapping the field still works, same caveat as
  // AppNamesModal.tsx.
  useEffect(() => {
    if (isOpen) {
      setValue(String(bpm));
      inputRef.current?.focus();
      inputRef.current?.select();
    }
  }, [isOpen, bpm]);

  if (!isOpen) return null;

  // Single source of truth for both the live invalid-state check below and
  // the actual commit path, so the two can never disagree about what counts
  // as valid: 'cancel' for an empty field (Set BPM stays disabled, but
  // Enter/commit on an empty field still closes without changing BPM,
  // matching this feature's behavior since BPMKeypadSheet), 'accept' in
  // [MIN_BPM, MAX_BPM], 'invalid' otherwise.
  const result = evaluateKeypadCommit(value, MIN_BPM, MAX_BPM);
  const canCommit = result.kind === 'accept';
  // Only a non-empty out-of-range value counts as a mistake worth flagging
  // -- an empty field is just "not filled in yet", not an error, so it
  // never shows this even though Set BPM is equally disabled for both.
  const showInvalid = result.kind === 'invalid';

  function handleChange(e: ChangeEvent<HTMLInputElement>) {
    // Defensive, not load-bearing: inputMode="numeric" + pattern="[0-9]*"
    // already gives a digits-only native keypad, but pattern alone doesn't
    // block a paste of non-digit text.
    setValue(e.target.value.replace(/[^0-9]/g, '').slice(0, 3));
  }

  function handleCommit() {
    if (result.kind === 'accept') {
      onCommit(result.bpm);
    } else if (result.kind === 'cancel') {
      onClose();
    }
    // 'invalid': Set BPM is disabled and the message below is already
    // showing -- nothing more to do here.
  }

  function handleKeyDown(e: ReactKeyboardEvent<HTMLInputElement>) {
    // The on-screen digits-only keyboard usually has no Return/Go key of
    // its own (unlike the full QWERTY keyboard) -- this covers a hardware
    // keyboard or the rare platform that does show one, and doubles as the
    // Set BPM button's keyboard equivalent. enterKeyHint="done" on the
    // input labels it accordingly wherever the platform does show one.
    if (e.key === 'Enter') {
      e.preventDefault();
      handleCommit();
    } else if (e.key === 'Escape') {
      onClose();
    }
  }

  return createPortal(
    <div className="bpm-keypad-modal" role="dialog" aria-modal="true" aria-label="Enter BPM">
      {/* onPointerDown, not onClick -- a real touch fires pointerdown/up
          immediately, in sync with the actual gesture, but the browser's
          compatibility "click" event is synthesized separately afterward
          and re-hit-tests the DOM at whatever point it actually fires. This
          modal opens directly under wherever the user tapped "Enter BPM",
          so a delayed click for that same tap could land on this backdrop
          (which now covers that exact spot) and close the modal a split
          second after it opened -- a real bug hit and fixed for
          Sheet.tsx/AppNamesModal.tsx's own backdrops (2026-09-21, see their
          comments); using onPointerDown here from the start avoids it
          entirely rather than needing the same fix later. */}
      <div className="bpm-keypad-modal__backdrop" onPointerDown={onClose} />
      <div className="bpm-keypad-modal__panel">
        <div className="bpm-keypad-modal__header">
          <span className="bpm-keypad-modal__title">BPM</span>
          <button type="button" className="bpm-keypad-modal__cancel" onClick={onClose}>
            Cancel
          </button>
        </div>

        <div className="bpm-keypad-modal__field-row">
          <input
            ref={inputRef}
            className={
              showInvalid ? 'bpm-keypad-modal__input bpm-keypad-modal__input--invalid' : 'bpm-keypad-modal__input'
            }
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            enterKeyHint="done"
            value={value}
            onChange={handleChange}
            onKeyDown={handleKeyDown}
            aria-label={`BPM, ${MIN_BPM} to ${MAX_BPM}`}
            aria-invalid={showInvalid}
          />
          <span className="bpm-keypad-modal__range">
            [{MIN_BPM}-{MAX_BPM}]
          </span>
        </div>

        {/* Persistent, not a timed toast (BPMKeypadSheet's old design) --
            stays up for as long as the value is genuinely invalid and
            clears itself the instant it isn't, rather than vanishing on a
            fixed timer whether or not the problem is actually fixed yet.
            Always rendered (with a non-breaking space when there's nothing
            to say) so showing/hiding the real message never shifts the
            layout of the button below it. */}
        <p
          className={
            showInvalid ? 'bpm-keypad-modal__message bpm-keypad-modal__message--invalid' : 'bpm-keypad-modal__message'
          }
          aria-live="polite"
        >
          {showInvalid ? `Enter a number from ${MIN_BPM} to ${MAX_BPM}.` : ' '}
        </p>

        <button type="button" className="bpm-keypad-modal__set" onClick={handleCommit} disabled={!canCommit}>
          Set BPM
        </button>
      </div>
    </div>,
    document.body,
  );
}
