import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { MouseEvent as ReactMouseEvent, ReactNode } from 'react';
import { SpeakerIcon, SpeakerMutedIcon } from '../components/icons';
import { VolumeSlider } from '../components/VolumeSlider';
import { lastInputWasKeyboard } from '../keyboard/inputModality';
import { useShortcutTitle } from '../keyboard/shortcutHints';
import {
  addVolumeDebugLine,
  copyText,
  VOLUME_DEBUG_MAX_LOG,
  VolumeDebugPanel,
  type VolumeDebugLine,
} from './VolumeDebugPanel';
import './VolumeButton.css';

interface VolumeButtonProps {
  volume: number;
  onVolumeChange: (volume: number) => void;
  // A count MainScreen bumps on each [ / ] key press: shows the level toast.
  keyPresses?: number;
  debugOverlay?: boolean;
  // Settings > Advanced > Debug > Volume Debug Overlay (VolumeDebugPanel.tsx).
  volumeDebug?: boolean;
}

// The slider's step: drags land on it and each arrow key moves by it. 1% felt
// too fine for the slider's size and how it's used (2026-09-28). Locked
// 2026-10-06 (was Settings > Advanced > Audio > Volume Step).
const VOLUME_STEP = 0.02;

// Un-muting by double-tap with nothing to go back to (muted when the app
// opened): this volume.
const UNMUTE_FALLBACK = 0.5;

// How long the volume keys' toast stays after the last press.
const KEY_TOAST_MS = 1200;

// A second press of the speaker within this long of the first is a
// double-tap: mute / un-mute.
const SPEAKER_DOUBLE_TAP_MS = 500;

// The speaker in the dial's bottom-right corner (since 2026-10-06; bottom-left
// from 2026-10-01, bottom-right before that, and in a footer row under Click
// until 2026-09-30): a button opening a vertical volume slider above it.
export function VolumeButton({
  volume,
  onVolumeChange,
  keyPresses = 0,
  debugOverlay = false,
  volumeDebug = false,
}: VolumeButtonProps) {
  const volumeTitle = useShortcutTitle('Volume', 'volumeDown', 'volumeUp');
  const muted = volume === 0;
  return (
    <VolumePopup
      volume={volume}
      onVolumeChange={onVolumeChange}
      step={VOLUME_STEP}
      title={volumeTitle}
      keyPresses={keyPresses}
      debugOverlay={debugOverlay}
      volumeDebug={volumeDebug}
    >
      {muted ? (
        <SpeakerMutedIcon className="volume-popup__icon" />
      ) : (
        <SpeakerIcon className="volume-popup__icon" />
      )}
    </VolumePopup>
  );
}

interface VolumePopupProps {
  volume: number;
  onVolumeChange: (volume: number) => void;
  step: number;
  title: string | undefined;
  keyPresses: number;
  debugOverlay: boolean;
  volumeDebug: boolean;
  children: ReactNode;
}

// The speaker as a button; pressing it opens a vertical volume slider above
// it. It stays open until a tap lands anywhere outside the button and panel
// (or the speaker is pressed again, or Esc). That tap isn't swallowed -- it
// still does whatever it landed on, so e.g. Play works in one tap.
function VolumePopup({
  volume,
  onVolumeChange,
  step,
  title,
  keyPresses,
  debugOverlay,
  volumeDebug,
  children,
}: VolumePopupProps) {
  const [open, setOpen] = useState(false);
  // The [ / ] keys change the volume with the pop-up closed, so a small toast
  // above the speaker shows the new level (2026-10-12; before, nothing on
  // screen moved). Every press restarts its timer. Skipped while the pop-up
  // is open, whose own label already shows it.
  const [keyToast, setKeyToast] = useState(false);
  useEffect(() => {
    if (keyPresses === 0) return;
    setKeyToast(true);
    const id = window.setTimeout(() => setKeyToast(false), KEY_TOAST_MS);
    return () => window.clearTimeout(id);
  }, [keyPresses]);
  // Double-tapping the slider mutes, remembering the volume it had; another
  // double-tap (while at 0) goes back to it. Kept here, not in the slider,
  // which unmounts whenever the panel closes -- so it lasts while the app is
  // open, though not across a reload.
  const volumeBeforeMuteRef = useRef<number | null>(null);
  const [debugLines, setDebugLines] = useState<VolumeDebugLine[]>([]);
  // Every event, unfolded and oldest first, for the overlay's Copy.
  const debugLogRef = useRef<string[]>([]);
  const [debugLogCount, setDebugLogCount] = useState(0);
  const [debugStatus, setDebugStatus] = useState<string | null>(null);
  const onDebug = useCallback((kind: string, text: string) => {
    setDebugLines((lines) => addVolumeDebugLine(lines, kind, text));
    const log = debugLogRef.current;
    log.push(`${performance.now().toFixed(0).padStart(8)} ${text}`);
    if (log.length > VOLUME_DEBUG_MAX_LOG) log.splice(0, log.length - VOLUME_DEBUG_MAX_LOG);
    setDebugLogCount(log.length);
  }, []);
  const onDebugCopy = useCallback(async () => {
    const header = [
      `EasyTiger volume debug log -- build ${__BUILD_SHA__}, ${new Date().toISOString()}`,
      navigator.userAgent,
      `step ${Math.round(step * 100)}%, ${window.innerWidth}x${window.innerHeight} @${window.devicePixelRatio}x`,
      'ms-since-load  +gap event y along(px from bottom)/length ...',
      '',
    ];
    const ok = await copyText([...header, ...debugLogRef.current].join('\n'));
    setDebugStatus(ok ? `copied ${debugLogRef.current.length}` : 'copy failed');
    setTimeout(() => setDebugStatus(null), 2000);
  }, [step]);
  // Debug: what the % label actually says after each volume change -- when
  // React commits it, and on the next animation frame (painted by then) --
  // to tell a value that didn't update from a label that didn't repaint.
  const valueRef = useRef<HTMLSpanElement | null>(null);
  useLayoutEffect(() => {
    if (!volumeDebug || !open) return;
    onDebug('render', `render ${Math.round(volume * 100)}% label "${valueRef.current?.textContent ?? '-'}"`);
    const id = requestAnimationFrame(() => onDebug('frame', `frame label "${valueRef.current?.textContent ?? '-'}"`));
    return () => cancelAnimationFrame(id);
  }, [volume, volumeDebug, open, onDebug]);
  const onDebugReset = useCallback(() => {
    debugLogRef.current = [];
    setDebugLogCount(0);
    setDebugLines([]);
    setDebugStatus(null);
  }, []);
  const onDoubleTap = useCallback(
    (volumeBefore: number) => {
      if (volumeBefore > 0) {
        volumeBeforeMuteRef.current = volumeBefore;
        onVolumeChange(0);
        if (volumeDebug) onDebug('mute', `MUTE (was ${Math.round(volumeBefore * 100)}%)`);
      } else {
        const back = volumeBeforeMuteRef.current ?? UNMUTE_FALLBACK;
        onVolumeChange(back);
        if (volumeDebug) onDebug('mute', `UN-MUTE -> ${Math.round(back * 100)}%`);
      }
    },
    [onVolumeChange, volumeDebug, onDebug],
  );
  // The speaker button: one tap opens or closes the pop-up, at once; a
  // double-tap mutes / un-mutes (same memory as the slider's double-tap) and
  // puts the pop-up back as it was before the first tap -- from closed it
  // flashes open for a moment, rather than making every single tap wait to
  // see whether a second is coming.
  const lastSpeakerTapRef = useRef<{ at: number; openBefore: boolean } | null>(null);
  const onSpeakerClick = useCallback(
    (e: ReactMouseEvent<HTMLButtonElement>) => {
      const now = performance.now();
      const last = lastSpeakerTapRef.current;
      const gap = last ? now - last.at : null;
      if (last && gap !== null && gap <= SPEAKER_DOUBLE_TAP_MS) {
        lastSpeakerTapRef.current = null;
        setOpen(last.openBefore);
        if (volumeDebug) onDebug('speaker', `speaker click +${Math.round(gap)}ms: double-tap YES`);
        onDoubleTap(volume);
        return;
      }
      if (volumeDebug) {
        onDebug(
          'speaker',
          `speaker click [${e.detail ? 'pointer' : 'key'}] ${gap === null ? 'first' : `+${Math.round(gap)}ms (>${SPEAKER_DOUBLE_TAP_MS})`}: toggle pop-up`,
        );
      }
      lastSpeakerTapRef.current = { at: now, openBefore: open };
      setOpen(!open);
    },
    [open, volume, volumeDebug, onDebug, onDoubleTap],
  );
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const sliderRef = useRef<HTMLDivElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const muted = volume === 0;

  // iOS Safari sometimes doesn't draw a change to the pop-up during a drag:
  // an iPhone log (2026-09-28) had the label's text at "0%" from the frame
  // it was set, while the screen kept showing "6%" until the finger lifted
  // (the release changes the thumb, which finally repainted it). So one frame
  // after each change, flip the panel's data-repaint, which moves the label
  // and slider onto / off their own compositing layer -- a repaint that
  // catches up whatever was skipped. Nothing about how they look changes.
  useEffect(() => {
    if (!open) return;
    const id = requestAnimationFrame(() => {
      const panel = panelRef.current;
      if (!panel) return;
      panel.dataset.repaint = panel.dataset.repaint === '1' ? '0' : '1';
      if (volumeDebug) onDebug('repaint', `repaint nudge ${panel.dataset.repaint}`);
    });
    return () => cancelAnimationFrame(id);
  }, [volume, open, volumeDebug, onDebug]);

  useEffect(() => {
    if (!open) return;
    // Keyboard users land on the slider; a touch moves no focus.
    if (lastInputWasKeyboard()) sliderRef.current?.focus();

    // Capture phase, so it sees the tap before anything that tap lands on
    // could stop it.
    function onPointerDown(e: PointerEvent) {
      if (e.target instanceof Node && wrapRef.current?.contains(e.target)) return;
      // The debug overlay's Copy / Reset (portaled outside) leave it open.
      if (e.target instanceof Element && e.target.closest('.volume-debug-panel')) return;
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
      {volumeDebug && (
        <VolumeDebugPanel
          lines={debugLines}
          logCount={debugLogCount}
          status={debugStatus}
          onCopy={onDebugCopy}
          onReset={onDebugReset}
        />
      )}
      {keyToast && !open && (
        <div className="volume-popup__key-toast" role="status">
          {muted ? 'Muted' : `Volume ${Math.round(volume * 100)}%`}
        </div>
      )}
      {open && (
        <div className="volume-popup__panel" ref={panelRef}>
          <span className="volume-popup__value" aria-hidden="true" ref={valueRef}>
            {Math.round(volume * 100)}%
          </span>
          <div className="volume-popup__slider">
            <VolumeSlider
              volume={volume}
              onChange={onVolumeChange}
              orientation="vertical"
              step={step}
              onDoubleTap={onDoubleTap}
              onDebug={volumeDebug ? onDebug : undefined}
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
          'round-btn',
          'volume-popup__btn',
          muted && 'volume-popup__btn--muted',
          open && 'volume-popup__btn--open',
          debugOverlay && 'debug-hit-target',
        ]
          .filter(Boolean)
          .join(' ')}
        onClick={onSpeakerClick}
        title={title}
        aria-label={muted ? 'Volume (muted)' : `Volume ${Math.round(volume * 100)}%`}
        aria-expanded={open}
      >
        {children}
      </button>
    </div>
  );
}
