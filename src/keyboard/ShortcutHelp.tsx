import { Fragment, useEffect, useRef } from 'react';
import { createPortal } from 'react-dom';
import { CloseIcon } from '../components/icons';
import { SHORTCUT_GROUPS } from './shortcuts';
import { useRestoreFocus } from './useRestoreFocus';
import './ShortcutHelp.css';

interface ShortcutHelpProps {
  isOpen: boolean;
  onClose: () => void;
}

// The `?` quick reference, rendered straight from SHORTCUT_GROUPS so it
// always lists exactly what the keys do. A centered card (it's mostly for
// desktop, where there's a keyboard); on a phone, reached from Settings, the
// same card just fills the width and scrolls. Esc and `?` are handled by the
// dispatcher (the 'help' scope), not here. Portaled to <body>, so it sits
// above the Settings sheet it can be opened from.
export function ShortcutHelp({ isOpen, onClose }: ShortcutHelpProps) {
  const panelRef = useRef<HTMLDivElement | null>(null);
  useRestoreFocus(isOpen);

  useEffect(() => {
    if (isOpen) panelRef.current?.focus();
  }, [isOpen]);

  if (!isOpen) return null;

  return createPortal(
    <div className="shortcut-help" role="dialog" aria-modal="true" aria-labelledby="shortcut-help-title">
      {/* onPointerDown, not onClick -- see Sheet.tsx's backdrop. */}
      <div className="shortcut-help__backdrop" onPointerDown={onClose} />
      <div className="shortcut-help__panel" ref={panelRef} tabIndex={-1}>
        <div className="shortcut-help__header">
          <h2 id="shortcut-help-title" className="shortcut-help__title">
            Keyboard Shortcuts
          </h2>
          <button type="button" className="shortcut-help__close" onClick={onClose} aria-label="Close">
            <CloseIcon className="shortcut-help__close-icon" />
          </button>
        </div>
        <div className="shortcut-help__groups">
          {SHORTCUT_GROUPS.map((group) => (
            <section key={group.title} className="shortcut-help__group">
              <h3 className="shortcut-help__group-title">{group.title}</h3>
              {group.note && <p className="shortcut-help__note">{group.note}</p>}
              <dl className="shortcut-help__rows">
                {group.rows.filter((row) => !row.hidden).map((row) => (
                  <div key={row.label} className="shortcut-help__row">
                    <dt className="shortcut-help__keys">
                      {row.keySets.map((set, k) => (
                        <span key={k} className="shortcut-help__keyset">
                          {set.map((binding, i) => (
                            <Fragment key={i}>
                              {i > 0 && <span className="shortcut-help__sep">/</span>}
                              {binding.keys.map((key, j) => (
                                <Fragment key={j}>
                                  {j > 0 && <span className="shortcut-help__plus">+</span>}
                                  <kbd className="shortcut-help__kbd">{key}</kbd>
                                </Fragment>
                              ))}
                            </Fragment>
                          ))}
                        </span>
                      ))}
                    </dt>
                    <dd className="shortcut-help__label">{row.label}</dd>
                  </div>
                ))}
              </dl>
            </section>
          ))}
        </div>
        <p className="shortcut-help__footer">Press ? to show or hide this list. Shortcuts can be turned off in Settings.</p>
      </div>
    </div>,
    document.body,
  );
}
