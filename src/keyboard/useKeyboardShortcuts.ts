import { useEffect, useRef } from 'react';
import { resumeAudioContext } from '../audio/audioEngine';
import { findBinding, type ShortcutId, type ShortcutScope } from './shortcuts';

// Keys a focused slider uses itself (VolumeSlider, Settings' range inputs).
const SLIDER_KEYS = new Set(['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Home', 'End', 'PageUp', 'PageDown']);

// Shortcuts that make sound, and so need the AudioContext unlocked from
// their own key's gesture (CLAUDE.md "AudioContext autoplay unlock").
const SOUNDING: ReadonlySet<ShortcutId> = new Set(['playStop', 'tap']);

function isTextEntry(el: Element): boolean {
  if (el instanceof HTMLTextAreaElement || el instanceof HTMLSelectElement) return true;
  if (el instanceof HTMLInputElement) {
    return !['range', 'checkbox', 'radio', 'button', 'submit', 'reset', 'color'].includes(el.type);
  }
  return el instanceof HTMLElement && el.isContentEditable;
}

function isSlider(el: Element): boolean {
  return el.getAttribute('role') === 'slider' || (el instanceof HTMLInputElement && el.type === 'range');
}

// Whether the browser (or a focused control) should have this key instead.
function leaveToBrowser(e: KeyboardEvent): boolean {
  // Never hijack browser/OS shortcuts (Cmd+R, Ctrl+L, Alt+...).
  if (e.ctrlKey || e.metaKey || e.altKey || e.isComposing) return true;
  const el = e.target instanceof Element ? e.target : null;
  if (!el) return false;
  if (isTextEntry(el)) return true;
  if (isSlider(el) && SLIDER_KEYS.has(e.key)) return true;
  // Space on a control someone Tabbed to activates that control, as usual.
  // A mouse-clicked button keeps focus too (Chrome), but doesn't match
  // :focus-visible, so Space stays Play/Stop there instead of re-pressing
  // whatever was last clicked. The exception is a control whose own action
  // *is* Space's shortcut (Play/Stop): a native button press fires on keyup,
  // but starting in time with an outside sound needs keydown, so the
  // shortcut keeps it.
  if (
    e.key === ' ' &&
    el.matches(':focus-visible') &&
    el.closest('button, a, [role="button"]') &&
    !el.closest('[data-space-shortcut]')
  ) {
    return true;
  }
  return false;
}

interface Options {
  enabled: boolean;
  scope: ShortcutScope;
  onShortcut: (id: ShortcutId, e: KeyboardEvent) => void;
}

// The single window-level keyboard dispatcher (docs/keyboard-shortcuts-spec.md).
// Capture phase, so it sees a key before a focused button's own default
// action. Bindings and scopes live in shortcuts.ts.
export function useKeyboardShortcuts({ enabled, scope, onShortcut }: Options) {
  const latest = useRef({ scope, onShortcut });
  useEffect(() => {
    latest.current = { scope, onShortcut };
  });

  useEffect(() => {
    if (!enabled) return;
    // Codes whose keydown ran a sounding shortcut, awaiting their keyup.
    const soundingDown = new Set<string>();

    function onKeyDown(e: KeyboardEvent) {
      if (leaveToBrowser(e)) return;
      const binding = findBinding(e, latest.current.scope);
      if (!binding) return;
      // Claimed even when a repeat is swallowed below: a held Space must not
      // scroll the page or press a focused button.
      e.preventDefault();
      if (e.repeat && !binding.repeat) return;
      if (SOUNDING.has(binding.id)) soundingDown.add(e.code);
      latest.current.onShortcut(binding.id, e);
    }

    // keydown is a user activation, and the handlers resume() from it
    // directly. iOS Safari has been seen to want a *completed* gesture
    // (click, not pointerdown) before a resume() goes through, so the
    // key's release gets its own independent resume() attempt too -- the
    // keyboard twin of the Play and Tap buttons' onClick companion calls.
    // Never coalesce the two.
    function onKeyUp(e: KeyboardEvent) {
      if (!soundingDown.delete(e.code)) return;
      e.preventDefault();
      void resumeAudioContext();
    }

    window.addEventListener('keydown', onKeyDown, true);
    window.addEventListener('keyup', onKeyUp, true);
    return () => {
      window.removeEventListener('keydown', onKeyDown, true);
      window.removeEventListener('keyup', onKeyUp, true);
    };
  }, [enabled]);
}
