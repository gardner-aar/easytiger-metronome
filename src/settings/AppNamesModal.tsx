import { useEffect, useRef } from 'react';
import type { KeyboardEvent } from 'react';
import { createPortal } from 'react-dom';
import { DEPLOYED_APP_HEADER_NAMES, extraAppHeaderNames } from './appHeaderNames';
import { useRestoreFocus } from '../keyboard/useRestoreFocus';
import './AppNamesModal.css';

interface AppNamesModalProps {
  isOpen: boolean;
  // Raw comma-separated text, exactly as typed -- parsed only for the preview
  // line below (and by the header itself), never rewritten here. Every edit
  // applies live, like every other Settings control; Done just closes.
  csv: string;
  onCsvChange: (csv: string) => void;
  onClose: () => void;
}

// Editor for Settings > Advanced > Fonts & Header > App Name Candidates: a
// text box for the comma-separated names, pinned to the TOP of the screen so
// the phone keyboard (which takes the bottom half) never covers it -- unlike
// the bottom-anchored Settings sheet, where the keyboard would sit on top of
// any input inside it. Portaled to <body>: .sheet-overlay__slider's transform
// would otherwise make it the containing block for this fixed-position
// modal, pinning it to the sheet instead of the viewport.
export function AppNamesModal({ isOpen, csv, onCsvChange, onClose }: AppNamesModalProps) {
  const textareaRef = useRef<HTMLTextAreaElement | null>(null);
  useRestoreFocus(isOpen);

  // Opens with the keyboard already up. (iOS may not honor a focus() made
  // outside the tap's own call stack -- if not, tapping the box still works.)
  useEffect(() => {
    if (isOpen) textareaRef.current?.focus();
  }, [isOpen]);

  if (!isOpen) return null;

  function handleKeyDown(e: KeyboardEvent<HTMLTextAreaElement>) {
    // The keyboard's "done"/return key finishes editing rather than adding a
    // line break -- the list is one line of CSV, however it wraps on screen.
    if (e.key === 'Enter') {
      e.preventDefault();
      onClose();
    } else if (e.key === 'Escape') {
      onClose();
    }
  }

  return createPortal(
    <div className="app-names-modal" role="dialog" aria-modal="true" aria-label="App Name Candidates">
      {/* onPointerDown, not onClick -- see Sheet.tsx's own backdrop comment
          for the real-device bug this fixes: opening this modal via the
          header's double-tap shortcut (MainScreen.tsx) puts this backdrop
          directly under the finger, and the browser's delayed, re-hit-tested
          "click" compatibility event for that same tap can land on it and
          close the modal it just opened, a split second after it appeared. */}
      <div className="app-names-modal__backdrop" onPointerDown={onClose} />
      <div className="app-names-modal__panel">
        <div className="app-names-modal__header">
          <span className="app-names-modal__title">App Name Candidates</span>
          <button type="button" className="app-names-modal__done" onClick={onClose}>
            Done
          </button>
        </div>
        <textarea
          ref={textareaRef}
          className="app-names-modal__textarea"
          value={csv}
          onChange={(e) => onCsvChange(e.target.value)}
          onKeyDown={handleKeyDown}
          rows={4}
          placeholder="$ Go, Mini$, TempoCat"
          aria-label="Candidate app names, separated by commas"
          enterKeyHint="done"
          autoCapitalize="words"
          autoCorrect="off"
          spellCheck={false}
        />
        <p className="app-names-modal__hint">
          Extra names to try on this device, after the deployed list. Separate names with commas. Use $ as shorthand
          for &ldquo;Metronome&rdquo;. Tapping the app name at the top of the main screen cycles through them all;
          swiping it right jumps straight back here instead.
        </p>
        <p className="app-names-modal__cycle">
          {[`${DEPLOYED_APP_HEADER_NAMES.length} listed`, ...extraAppHeaderNames(csv)].join(' → ')}
        </p>
      </div>
    </div>,
    document.body,
  );
}
