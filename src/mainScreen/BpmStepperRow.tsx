import { useCallback, useRef } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { resumeAudioContext } from '../audio/audioEngine';
import { MinusIcon, PlusIcon, PlayIcon, StopIcon } from '../components/icons';
import { clampBpm } from '../bpm/constants';
import type { StartStopSide } from '../persistence/appState';
import {
  DEFAULT_PLAY_LOOK,
  playButtonLookProps,
  playButtonPressHandlers,
  playDropStyle,
  type PlayButtonLook,
} from './playButtonLook';
import { useShortcutTitle } from '../keyboard/shortcutHints';
import './BpmStepperRow.css';

interface BpmStepperRowProps {
  bpm: number;
  onChange: (bpm: number) => void;
  // Receives the BPM number button, so the keypad can line its top key row
  // up with it (see BPMKeypadSheet's anchorRef).
  onOpenKeypad: (anchor: HTMLElement) => void;
  isPlaying: boolean;
  onPlayStop: () => void;
  // useHoldToSkipMM, owned by MainScreen.tsx (not here) -- it also needs
  // isHolding to color the dial ring while a hold is repeating (BPMDial.tsx,
  // stepperHoldActive), and the dial and this row are siblings under it, not
  // parent/child, so the hook has to live at their common ancestor.
  startHold: (direction: 1 | -1) => void;
  clearHold: () => void;
  debugOverlay?: boolean;
  // Settings > Start/Stop Location -- 'right' is the original layout;
  // 'left' swaps the BPM number and Play/Stop columns (see
  // .bpm-row--start-left in BpmStepperRow.css) for easier one-handed use by
  // left-handed players. The Minus/Plus pair stays centered either way.
  startStopSide?: StartStopSide;
  // Settings > Advanced > Start/Stop Button look tests (playButtonLook.ts).
  startStopLook?: PlayButtonLook;
  // Settings > Advanced > Tap Tempo > Compare With EMA (test): the tap
  // session's unrounded average and EMA BPMs, shown small under the number
  // (dimmed once the session has ended). Null hides it.
  tapCompare?: { average: number; ema: number; active: boolean } | null;
}

// BPM number (left), Minus/Plus circles (centered), and the Play/Stop circle
// (right) -- three columns, all top-aligned, per docs/wireframe - main
// screen.png. The "BPM" label itself now lives inside the dial (see
// BPMDial.tsx), not here. The number and the Play/Stop button are
// deliberately the tallest content in the row (see BpmStepperRow.css) so
// they naturally extend down to meet the dial below, the way the old
// floating BPM readout used to dip into the dial's corner. Tap-tempo lives
// on the dial itself now (see BPMDial.tsx) -- the Play/Stop button that used
// to sit there moved up into this row instead.
export function BpmStepperRow({
  bpm,
  onChange,
  onOpenKeypad,
  isPlaying,
  onPlayStop,
  startHold,
  clearHold,
  debugOverlay = false,
  startStopSide = 'right',
  startStopLook = DEFAULT_PLAY_LOOK,
  tapCompare = null,
}: BpmStepperRowProps) {
  const bpmTitle = useShortcutTitle('Type a BPM', 'keypadDigit', 'keypadOpen');
  const minusTitle = useShortcutTitle('BPM −1', 'bpmDown');
  const plusTitle = useShortcutTitle('BPM +1', 'bpmUp');
  const playTitle = useShortcutTitle('Play / Stop', 'playStop');
  // Fires on pointerdown (not click, which only resolves on pointerup) so
  // rapid repeated taps register immediately instead of each one waiting
  // for a full press-release cycle -- same pattern as BPMKeypadSheet. A
  // hold past useHoldToSkipMM's delay layers a repeating MM-tick skip on
  // top, without changing this instant first step at all.
  const onStepPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLButtonElement>, direction: 1 | -1) => {
      e.preventDefault();
      try {
        // Kept so this still reliably receives pointerup/pointercancel no
        // matter where the finger ends up (see onStepPointerMove below for
        // why that's no longer "wherever" for the hold itself). Guarded:
        // setPointerCapture can throw if there's no active pointer session
        // at this exact instant (e.g. a very fast repeated tap) -- rare, but
        // letting that abort the rest of this handler would silently break
        // the button's basic step entirely, not just the long-press.
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignored -- the step below still applies either way.
      }
      onChange(clampBpm(bpm + direction));
      startHold(direction);
    },
    [bpm, onChange, startHold],
  );

  // A held Minus/Plus is a button, not a drag surface -- unlike the dial,
  // there's no meaning to "how far the finger traveled" here (the skip
  // amount is fixed, the next MM tick), so dragging off it should just stop
  // the repeat, matching how a native button cancels a hold when the finger
  // leaves it. setPointerCapture above keeps delivering pointermove here
  // regardless of where the finger actually is, so this checks the real
  // geometry by hand rather than relying on pointerleave/pointerout, whose
  // behavior under an active capture is inconsistent across engines.
  const onStepPointerMove = useCallback(
    (e: ReactPointerEvent<HTMLButtonElement>) => {
      const rect = e.currentTarget.getBoundingClientRect();
      const inside = e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom;
      if (!inside) clearHold();
    },
    [clearHold],
  );

  // Play/Stop reacts on pointerdown rather than waiting for click (which
  // only fires after pointerup) -- for a metronome, the gap between a real
  // touch landing and click firing is exactly the latency a musician feels
  // when trying to tap Play in sync with a live performer or a track, so it
  // needs to be as small as physically possible. onClick is kept as a
  // fallback purely for keyboard activation (Enter/Space on a focused
  // button dispatches click with no preceding pointerdown) -- this ref
  // tracks whether pointerdown already handled the current interaction, so
  // the click that follows a real pointer press doesn't toggle a second
  // time. Carried over unchanged from when this button lived on the dial.
  const playPointerHandledRef = useRef(false);

  const rowClassName = [
    'bpm-row',
    startStopSide === 'left' && 'bpm-row--start-left',
  ]
    .filter(Boolean)
    .join(' ');

  const playButton = playButtonLookProps(startStopLook);

  return (
    <div className={rowClassName} style={playDropStyle(startStopLook)}>
      <div className="bpm-row__number-col">
        <button
          type="button"
          className={debugOverlay ? 'bpm-row__value-btn debug-hit-target' : 'bpm-row__value-btn'}
          onClick={(e) => onOpenKeypad(e.currentTarget)}
          title={bpmTitle}
          aria-label="Enter BPM"
        >
          <span className="bpm-row__value">
            {/* Each digit gets its own fixed-width box (BpmStepperRow.css)
                rather than relying on font-variant-numeric: tabular-nums
                alone -- that CSS property only works if the font itself
                ships a tabular-figures variant, which not every test font
                in testFonts.ts does (Poppins, notably, doesn't), so a
                proportional font's digits still visibly shift left/right as
                the value changes even with tabular-nums set. Fixed-width
                boxes work regardless of the font's own metrics. */}
            {String(bpm)
              .split('')
              .map((digit, i) => (
                <span key={i} className="bpm-row__digit">
                  {digit}
                </span>
              ))}
          </span>
        </button>
        {tapCompare && (
          <div
            className={tapCompare.active ? 'bpm-row__tap-compare' : 'bpm-row__tap-compare bpm-row__tap-compare--ended'}
            aria-hidden="true"
          >
            <span>Avg {tapCompare.average.toFixed(1)}</span>
            <span>EMA {tapCompare.ema.toFixed(1)}</span>
          </div>
        )}
      </div>

      <div className="bpm-row__stepper">
        <button
          type="button"
          className={debugOverlay ? 'bpm-row__step-btn debug-hit-target' : 'bpm-row__step-btn'}
          onPointerDown={(e) => onStepPointerDown(e, -1)}
          onPointerMove={onStepPointerMove}
          onPointerUp={clearHold}
          onPointerCancel={clearHold}
          title={minusTitle}
          aria-label="Decrease tempo"
        >
          <MinusIcon className="bpm-row__step-icon" />
        </button>

        <button
          type="button"
          className={debugOverlay ? 'bpm-row__step-btn debug-hit-target' : 'bpm-row__step-btn'}
          onPointerDown={(e) => onStepPointerDown(e, 1)}
          onPointerMove={onStepPointerMove}
          onPointerUp={clearHold}
          onPointerCancel={clearHold}
          title={plusTitle}
          aria-label="Increase tempo"
        >
          <PlusIcon className="bpm-row__step-icon" />
        </button>
      </div>

      <button
        type="button"
        className={debugOverlay ? `${playButton.className} debug-hit-target` : playButton.className}
        style={playButton.style}
        {...playButtonPressHandlers}
        onPointerDown={(e) => {
          playButtonPressHandlers.onPointerDown(e);
          if (e.button !== 0) return;
          playPointerHandledRef.current = true;
          onPlayStop();
        }}
        onClick={() => {
          // Bug report (2026-09): on real iPhone Safari, the FIRST tap on
          // this button never actually starts audio -- resumeAudioContext()
          // called from onPointerDown above (as directly/synchronously
          // gesture-tied as it can be) still doesn't resolve until a
          // SECOND, separate tap happens, sometimes seconds later. Removing
          // a separate proactive "unlock on first touch anywhere" listener
          // didn't change this at all, which rules out that being about
          // trust in a generic/indirect caller.
          //
          // Next theory, well-documented for iOS Safari specifically:
          // WebKit's autoplay-unlock heuristic has historically keyed off
          // discrete "gesture completed" events (click/touchend), not
          // touchstart/pointerdown -- unlike Chrome, which is lenient about
          // pointerdown. This call is an additional, independent resume()
          // attempt tied specifically to this same tap's click phase
          // (fires microseconds after the pointerdown above, same
          // physical touch) to test that theory -- if it's right, the
          // pointerdown-triggered play() above (still awaiting its own
          // resumeAudioContext() call) should unblock almost immediately
          // once THIS call satisfies Safari's gate, rather than needing an
          // entirely separate second tap. Deliberately NOT calling
          // onPlayStop() again here -- only resuming, never touching the
          // play/stop toggle itself, so this can't cause a double-toggle.
          void resumeAudioContext();
          if (playPointerHandledRef.current) {
            playPointerHandledRef.current = false;
            return;
          }
          onPlayStop();
        }}
        title={playTitle}
        aria-label={isPlaying ? 'Stop' : 'Play'}
        aria-pressed={isPlaying}
      >
        {isPlaying ? <StopIcon /> : <PlayIcon />}
      </button>
    </div>
  );
}
