import { useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { GearIcon, SpeakerIcon, SpeakerMutedIcon } from '../components/icons';
import { VolumeSlider } from '../components/VolumeSlider';
import { lastInputWasKeyboard } from '../keyboard/inputModality';
import { useShortcutTitle } from '../keyboard/shortcutHints';
import './FooterRow.css';

interface FooterRowProps {
  volume: number;
  onVolumeChange: (volume: number) => void;
  onOpenSettings: () => void;
  // Settings > Advanced > Audio > Volume Pop-Up: the speaker is a button
  // that opens a vertical slider above it (true), or the original
  // always-visible horizontal slider (false).
  volumePopup: boolean;
  debugOverlay?: boolean;
}

// With the slider always visible: Volume and Gear grouped together and
// centered as a unit (see FooterRow.css), Volume first then Gear. With the
// pop-up: the same 3 columns as the Click/Count/Sub row above, the speaker
// centered under the first and the Gear under the third.
export function FooterRow({ volume, onVolumeChange, onOpenSettings, volumePopup, debugOverlay = false }: FooterRowProps) {
  const settingsTitle = useShortcutTitle('Settings', 'settings');
  const volumeTitle = useShortcutTitle('Volume', 'volumeDown', 'volumeUp');
  const muted = volume === 0;
  const speaker = muted ? (
    <SpeakerMutedIcon className="footer-row__speaker-icon" />
  ) : (
    <SpeakerIcon className="footer-row__speaker-icon" />
  );

  return (
    <div className={volumePopup ? 'footer-row footer-row--columns' : 'footer-row'}>
      {volumePopup ? (
        <VolumePopup volume={volume} onVolumeChange={onVolumeChange} title={volumeTitle} debugOverlay={debugOverlay}>
          {speaker}
        </VolumePopup>
      ) : (
        <div className="footer-row__volume">
          {speaker}
          <VolumeSlider volume={volume} onChange={onVolumeChange} debugOverlay={debugOverlay} title={volumeTitle} />
        </div>
      )}
      <button
        type="button"
        className={debugOverlay ? 'footer-row__settings-btn debug-hit-target' : 'footer-row__settings-btn'}
        onClick={onOpenSettings}
        title={settingsTitle}
        aria-label="App settings"
      >
        <GearIcon className="footer-row__icon" />
      </button>
    </div>
  );
}

interface VolumePopupProps {
  volume: number;
  onVolumeChange: (volume: number) => void;
  title: string | undefined;
  debugOverlay: boolean;
  children: ReactNode;
}

// The speaker as a button; pressing it opens a vertical volume slider above
// it. It stays open until a tap lands anywhere outside the button and panel
// (or the speaker is pressed again, or Esc). That tap isn't swallowed -- it
// still does whatever it landed on, so e.g. Play works in one tap.
function VolumePopup({ volume, onVolumeChange, title, debugOverlay, children }: VolumePopupProps) {
  const [open, setOpen] = useState(false);
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const sliderRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const muted = volume === 0;

  useEffect(() => {
    if (!open) return;
    // Keyboard users land on the slider; a touch moves no focus.
    if (lastInputWasKeyboard()) sliderRef.current?.focus();

    // Capture phase, so it sees the tap before anything that tap lands on
    // could stop it.
    function onPointerDown(e: PointerEvent) {
      if (e.target instanceof Node && wrapRef.current?.contains(e.target)) return;
      setOpen(false);
    }
    function onKeyDown(e: KeyboardEvent) {
      if (e.key !== 'Escape') return;
      const hadFocus = wrapRef.current?.contains(document.activeElement) ?? false;
      setOpen(false);
      if (hadFocus) buttonRef.current?.focus();
    }
    // touch-action: none alone hasn't always stopped iOS Safari's own
    // double-tap handling (see the dial cluster, BPMDial.tsx), so the
    // native touchstart is cancelled too. React's touchstart is passive,
    // hence a native, non-passive listener. Pointer events still fire.
    const panel = panelRef.current;
    const cancelTouch = (e: TouchEvent) => e.preventDefault();
    panel?.addEventListener('touchstart', cancelTouch, { passive: false });
    window.addEventListener('pointerdown', onPointerDown, true);
    window.addEventListener('keydown', onKeyDown, true);
    return () => {
      panel?.removeEventListener('touchstart', cancelTouch);
      window.removeEventListener('pointerdown', onPointerDown, true);
      window.removeEventListener('keydown', onKeyDown, true);
    };
  }, [open]);

  return (
    <div className="volume-popup" ref={wrapRef}>
      {open && (
        <div className="volume-popup__panel" ref={panelRef}>
          <span className="volume-popup__value" aria-hidden="true">
            {Math.round(volume * 100)}%
          </span>
          <div className="volume-popup__slider">
            <VolumeSlider
              volume={volume}
              onChange={onVolumeChange}
              orientation="vertical"
              debugOverlay={debugOverlay}
              sliderRef={(el) => (sliderRef.current = el)}
            />
          </div>
        </div>
      )}
      <button
        ref={buttonRef}
        type="button"
        className={[
          'footer-row__settings-btn',
          'volume-popup__btn',
          muted && 'volume-popup__btn--muted',
          open && 'volume-popup__btn--open',
          debugOverlay && 'debug-hit-target',
        ]
          .filter(Boolean)
          .join(' ')}
        onClick={() => setOpen((o) => !o)}
        title={title}
        aria-label={muted ? 'Volume (muted)' : `Volume ${Math.round(volume * 100)}%`}
        aria-expanded={open}
      >
        {children}
      </button>
    </div>
  );
}
