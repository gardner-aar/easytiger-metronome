import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { CSSProperties, PointerEvent as ReactPointerEvent, RefObject } from 'react';
import { getAudioContext, resumeAudioContext } from '../audio/audioEngine';
import { playTapClick } from '../audio/clickSound';
import { CheckIcon, CloseIcon } from '../components/icons';
import { info } from '../debug/log';
import { Sheet } from '../sheet/Sheet';
import { SheetHeader } from '../sheet/SheetHeader';
import { MAX_BPM, MIN_BPM } from './constants';
import { TapTempoTracker } from './tapTempo';
import './TapTempoSheet.css';

// How many raw BPMs fit beside Reset: "120.3" at 15px tabular is ~40px, +12px
// gap, in the ~240px left of Reset on a 375px-wide iPhone SE.
const RAW_SHOWN = 4;

interface TapTempoSheetProps {
  isOpen: boolean;
  currentBpm: number;
  alpha: number;
  volume: number;
  // Diameter of the big Tap button (Settings > Advanced > Tap Tempo).
  buttonSize: number;
  // The dial's small Tap button (which opened the sheet). The big Tap button
  // is centered on the same spot, so the finger that opened the sheet is
  // already on it -- same spacer technique as BPMKeypadSheet's anchorRef.
  anchorRef: RefObject<HTMLElement | null>;
  onClose: () => void;
  onCommit: (bpm: number) => void;
}

// Taps only estimate here; nothing touches the app's BPM until the check.
// Tap reacts on pointerdown (a musician tapping along needs the smallest
// touch-to-sound gap) with a click-tied resumeAudioContext() as well -- see
// CLAUDE.md "AudioContext autoplay unlock". The check commits on pointerup,
// like BPMKeypadSheet's, so the lifting finger can't punch through.
export function TapTempoSheet({
  isOpen,
  currentBpm,
  alpha,
  volume,
  buttonSize,
  anchorRef,
  onClose,
  onCommit,
}: TapTempoSheetProps) {
  const trackerRef = useRef<TapTempoTracker | null>(null);
  if (!trackerRef.current) trackerRef.current = new TapTempoTracker({ alpha, minBpm: MIN_BPM, maxBpm: MAX_BPM });
  useEffect(() => {
    trackerRef.current?.setAlpha(alpha);
  }, [alpha]);

  const [estimate, setEstimate] = useState<number | null>(null);
  const [raw, setRaw] = useState<number[]>([]);
  // Mirror of estimate for commit(), written with it (an Enter in the same
  // tick as a tap still sees it).
  const estimateRef = useRef<number | null>(null);

  function reset() {
    trackerRef.current?.reset();
    estimateRef.current = null;
    setEstimate(null);
    setRaw([]);
  }

  useEffect(() => {
    if (isOpen) reset();
  }, [isOpen]);

  function tap() {
    const ctx = getAudioContext();
    if (ctx.state !== 'running') info('[TapTempoSheet] tap while AudioContext not running, state=', ctx.state);
    playTapClick(ctx, volume);
    const { bpm, rawBpm } = trackerRef.current!.registerTap();
    estimateRef.current = bpm;
    setEstimate(bpm);
    if (rawBpm !== null) setRaw((prev) => [...prev, rawBpm].slice(-RAW_SHOWN));
  }

  function commit() {
    const bpm = estimateRef.current;
    if (bpm !== null) onCommit(Math.min(MAX_BPM, Math.max(MIN_BPM, Math.round(bpm))));
    onClose();
  }

  // Same bottom-spacer alignment as BPMKeypadSheet (see its comment): the
  // tap button's resting center lands on the anchor's center, clamped so
  // the panel never passes its max-height or the spacer goes negative.
  const tapRef = useRef<HTMLButtonElement | null>(null);
  const [anchorSpacer, setAnchorSpacer] = useState(0);
  const anchorSpacerRef = useRef(0);
  useLayoutEffect(() => {
    if (!isOpen) return;
    const anchor = anchorRef.current;
    const target = tapRef.current;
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
  }, [isOpen, anchorRef, buttonSize]);

  // Hardware keyboard: Space taps, Enter commits, Escape cancels. Through a
  // ref so the listener doesn't re-subscribe on every render.
  const keyRef = useRef({ tap, commit });
  useEffect(() => {
    keyRef.current = { tap, commit };
  });
  useEffect(() => {
    if (!isOpen) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.code === 'Space') {
        if (!e.repeat) keyRef.current.tap();
      } else if (e.key === 'Enter') {
        keyRef.current.commit();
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

  function handleTapPointerDown(e: ReactPointerEvent<HTMLButtonElement>) {
    if (e.button !== 0) return;
    e.preventDefault();
    tap();
  }

  const ready = estimate !== null;

  return (
    <Sheet isOpen={isOpen} onClose={onClose} panelClassName="tap-tempo-panel">
      {(headerSlot) => (
        <div className="tap-tempo" style={{ paddingBottom: anchorSpacer }}>
          <SheetHeader
            headerSlot={headerSlot}
            title="Tap Tempo"
            left={
              <button type="button" className="sheet-header__btn" onClick={onClose} aria-label="Cancel">
                <CloseIcon className="sheet-header__icon" />
              </button>
            }
            right={
              <button
                type="button"
                className={ready ? 'sheet-header__btn tap-tempo__check tap-tempo__check--ready' : 'sheet-header__btn tap-tempo__check'}
                aria-label="Set BPM"
                onPointerDown={(e) => e.preventDefault()}
                onPointerUp={commit}
              >
                <CheckIcon className="sheet-header__icon" />
              </button>
            }
          />

          <div className={ready ? 'tap-tempo__display' : 'tap-tempo__display tap-tempo__display--empty'} aria-live="polite">
            {ready ? Math.round(estimate) : '–'}
          </div>
          <div className="tap-tempo__hint-row">
            <span>Now {currentBpm}</span>
            <span>{ready ? 'Tapped BPM' : 'Tap along to the beat'}</span>
          </div>

          <button
            ref={tapRef}
            type="button"
            className="tap-tempo__tap"
            style={{ '--tap-size': `${buttonSize}px` } as CSSProperties}
            onPointerDown={handleTapPointerDown}
            // The tap itself happens on pointerdown; this only gives iOS
            // Safari the completed-gesture resume() it needs (CLAUDE.md).
            onClick={() => void resumeAudioContext()}
          >
            Tap
          </button>

          <div className="tap-tempo__footer">
            <div className="tap-tempo__raw">
              <div className="tap-tempo__raw-label">Raw BPM between taps</div>
              <ol className="tap-tempo__raw-list">
                {raw.length === 0 ? (
                  <li className="tap-tempo__raw-empty">–</li>
                ) : (
                  raw.map((v, i) => (
                    <li
                      key={i}
                      className={i === raw.length - 1 ? 'tap-tempo__raw-item tap-tempo__raw-item--latest' : 'tap-tempo__raw-item'}
                    >
                      {v.toFixed(1)}
                    </li>
                  ))
                )}
              </ol>
            </div>
            <button
              type="button"
              className="tap-tempo__reset"
              onClick={reset}
              disabled={!ready && raw.length === 0}
            >
              Reset
            </button>
          </div>
        </div>
      )}
    </Sheet>
  );
}
