import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { thumbGeometry, type DialLook } from './dialLook';
import type { CSSProperties, PointerEvent as ReactPointerEvent, ReactNode, RefObject } from 'react';
import { resumeAudioContext } from '../audio/audioEngine';
import type { TapSessionState } from './useTapSession';
import { clampBpm, MM_TICKS } from './constants';
import { angleToBpm, bpmToAngle, buildTickAnchors, LABELED_MM_TICKS, SUBTICK_BPMS } from './dialGeometry';
import {
  advanceRelativeDrag,
  DOUBLE_TAP_HINT_MAX,
  DOUBLE_TAP_HINT_TOAST_MS,
  isSecondTap,
  qualifiesAsTap,
  RELATIVE_MIN_RADIUS,
  RIPPLE_CANCEL_MS,
  RIPPLE_CLOSE_MS,
  SNAP_TOAST_MAX,
  startRelativeDrag,
  type DialDragMode,
  type RelativeDragState,
  type TapRecord,
} from './relativeDrag';
import { useShortcutTitle } from '../keyboard/shortcutHints';
import './BPMDial.css';

// Dial geometry: a near-full circle with a gap at the bottom, gauge-style,
// so a user never has to drag all the way around. 0deg = 3 o'clock, 90deg =
// 6 o'clock, increasing clockwise. The gap's size (dialCutoutPercent, a
// fraction of the full circle) is configurable via Settings > Advanced;
// it's centered on 90deg (6 o'clock) either way, so growing or shrinking it
// never shifts where the gap sits, just how wide it is.
const SIZE = 320;
const CENTER = SIZE / 2;
const TRACK_RADIUS = 128;
const TICK_OUTER_RADIUS = 122;

// A capacitive touchscreen's reported contact point can drift a little as a
// finger peels off the glass during lift-off, producing a final pointerup
// position a few BPM away from where the user actually meant to stop. On
// release, instead of trusting that raw final value, we compare it to where
// the finger was RELEASE_LOOKBACK_MS earlier: if the user had already
// paused there, the difference is small and we use that pre-wobble value;
// if they were still actively dragging, the difference is large and the
// literal final position is trusted as intentional. Thresholded in raw
// pointer distance (viewBox units, roughly screen px at the dial's typical
// rendered size), not BPM -- a fixed BPM threshold is too loose near the
// center, where the same few px of wobble implies many more BPM than it
// does near the ring (see Settings > Advanced > Debug Drag Overlay).
//
// RELEASE_DEADZONE_PX was calibrated from real on-device debug captures
// (docs/test dial - jump 0{1..4}.png): four unwanted releases, all with
// diff_px of 9.1-14.7 -- comfortably past the original 8px guess, so none
// were caught. It now sits with margin above that observed range.
//
// RELEASE_LOOKBACK_MS was briefly raised to 150ms on the (wrong) theory
// that 100ms wasn't giving a truly at-rest sample. A second round of
// captures (docs/test dial 2 - jump 0{1..4}.png) showed the opposite
// problem: several real releases had a history of only 1-4 samples, all
// younger than 150ms, so *no* sample ever qualified as "settled" -- the
// deadzone comparison never even ran, and the raw final position went
// through uncorrected regardless of how far off it was. Reverted to
// 100ms, and -- more importantly -- onPointerUp below no longer gives up
// when nothing qualifies: it falls back to the oldest sample still in the
// history buffer (down to the pointerdown sample itself for a very short
// gesture), so a quick release always gets compared against *something*.
// HISTORY_MAX_AGE_MS just bounds how much move history is kept during a
// long drag.
const RELEASE_LOOKBACK_MS = 100;
const RELEASE_DEADZONE_PX = 16;
const HISTORY_MAX_AGE_MS = 500;

// The dial's pointer handlers sit on the whole dial cluster (the BPM/Play/-/+
// row above the ring plus the ring itself), not just the ring's SVG, so the
// area a touch can start a drag in (outerStartRadius, Settings > Advanced >
// BPM Dial; the yellow dotted circle in Debug Drag Overlay) can be
// bigger than the SVG. That makes "which control owns this touch" an explicit
// rule instead of a stacking accident: a touch that lands on any of these
// (Play/Stop, the -/+ rocker, the BPM number that opens the keypad, Tap, at
// either size) belongs to that control and never starts a drag, however large
// the circle is. outerStartRadius only gates the *start* of a drag (see
// onPointerDown); an already-started drag is free to stray past it, since the
// angle stays perfectly stable out there (unlike near the center).
const INTERACTIVE_SELECTOR = 'button, a, input, select, textarea, [role="button"], [role="slider"]';

function isInteractiveTarget(target: EventTarget | null): boolean {
  return target instanceof Element && target.closest(INTERACTIVE_SELECTOR) !== null;
}

interface HistoryEntry {
  t: number;
  bpm: number;
  x: number;
  y: number;
}

// One touch in relative drag mode (see relativeDrag.ts), held in a ref rather
// than React state so the move/up handlers always see the latest value.
interface RelativeGesture {
  rel: RelativeDragState;
  downT: number;
  downX: number;
  downY: number;
  // This touch was the second tap of a double-tap and already set the BPM.
  doubleTap: boolean;
}

interface PointerVector {
  x: number;
  y: number;
  radius: number;
  angleDeg: number;
}

// The double-tap ripple (see the ripple state comment in the component body).
interface RippleState {
  id: number;
  x: number;
  y: number;
  phase: 'open' | 'closing' | 'cancel';
}

// Reported live (gated behind debugOverlay, see BPMDialProps) so
// Settings > Advanced > Debug Drag Overlay can show what the drag math is
// actually doing in real time -- see DialDebugPanel.
export interface DialDebugInfo {
  event: 'down' | 'move' | 'up' | 'cancel';
  dragging: boolean;
  x: number;
  y: number;
  radius: number;
  angleDeg: number;
  liveBpm: number;
  historyLength: number;
  // True while the pointer sits within noStartRadius -- gates whether a
  // 'down' event starts a drag at all, but is purely informational for
  // move/up/cancel (an already-started drag keeps tracking through it).
  inNoStartZone: boolean;
  // True past outerStartRadius -- informational for move/up/cancel (an
  // already-started drag keeps tracking out there), but gates whether a
  // 'down' event actually started a drag at all.
  beyondRing: boolean;
  release?: {
    finalBpm: number;
    settledBpm: number | null;
    diffPx: number | null;
    committedBpm: number;
    source: 'final' | 'settled';
    // Which comparison the settled value (if any) came from -- 'lookback'
    // found a sample genuinely >= RELEASE_LOOKBACK_MS old; 'gesture-start'
    // is the fallback for a gesture too short to have one, using the
    // oldest sample still in the buffer instead; 'none' means there was no
    // history to compare against at all (shouldn't happen in practice,
    // since pointerdown always seeds at least one entry).
    settledSource: 'lookback' | 'gesture-start' | 'none';
  };
  // Relative drag mode only (Settings > Advanced > Dial).
  mode?: DialDragMode;
  thumbAngle?: number;
  // Farthest the finger has been from touchdown; the thumb only starts to
  // turn once this passes DRAG_SLOP_PX, and a "tap" never gets there.
  travel?: number;
  // How the touch that just ended was classified ('up' only).
  touch?: 'tap' | 'double-tap' | 'drag';
}

// How long the "Double-tap MM snap On" toast stays, and how far (SVG units)
// its center is kept from the ring box's sides.
const SNAP_TOAST_MS = 1500;
const SNAP_TOAST_EDGE = 62;

// The M.M. tick nearest `bpm` by where it sits on the ring (the ring isn't
// linear in BPM, so "nearest on screen" is what a finger aims at).
function nearestMMTickByAngle(bpm: number, anchors: Parameters<typeof bpmToAngle>[1]): number {
  const a = bpmToAngle(bpm, anchors);
  let best = MM_TICKS[0];
  let bestDist = Infinity;
  for (const t of MM_TICKS) {
    const d = Math.abs(bpmToAngle(t, anchors) - a);
    if (d < bestDist) {
      best = t;
      bestDist = d;
    }
  }
  return best;
}

function polar(cx: number, cy: number, r: number, angleDeg: number) {
  const rad = (angleDeg * Math.PI) / 180;
  return { x: cx + r * Math.cos(rad), y: cy + r * Math.sin(rad) };
}

function arcPath(cx: number, cy: number, r: number, a0: number, a1: number): string {
  const p0 = polar(cx, cy, r, a0);
  const p1 = polar(cx, cy, r, a1);
  const large = a1 - a0 > 180 ? 1 : 0;
  return `M ${p0.x} ${p0.y} A ${r} ${r} 0 ${large} 1 ${p1.x} ${p1.y}`;
}

function retriggerClass(el: Element | null, className: string) {
  if (!el) return;
  el.classList.remove(className);
  void el.getBoundingClientRect();
  el.classList.add(className);
}

interface BPMDialProps {
  bpm: number;
  // Settings > Advanced > BPM Dial's thumb/arc look tests.
  look: DialLook;
  onChange: (bpm: number) => void;
  // The center Tap button (useTapSession.ts, owned by MainScreen): onTap
  // on every pointerdown. While a session is active the button grows to
  // tapActiveSize (px) -- a bigger target, and the sign a session is on --
  // with a toast above it counting down the taps before the BPM is set.
  // tapButtonRef lets the session tell Tap from other controls.
  tapSession: TapSessionState;
  tapActiveSize: number;
  // `at`: the press's own event timestamp (performance.now()'s clock).
  onTap: (at: number) => void;
  tapButtonRef?: RefObject<HTMLButtonElement | null>;
  dialTickSpacing: number;
  dialCutoutPercent: number;
  // Neither a tap nor a drag can start within this radius of center (a
  // likely near-miss on the Tap button) -- see onPointerDown. A drag
  // already under way is free to move through it regardless -- see
  // onPointerMove.
  noStartRadius: number;
  // A touch can only START a drag (or tap) within this radius of center, in
  // the dial's 320-unit viewBox. Can exceed the SVG's own 160-unit half-width;
  // see INTERACTIVE_SELECTOR above for why that's safe.
  outerStartRadius: number;
  // Rendered above the ring inside the same gesture surface -- the
  // BPM/Play/-/+ row (BpmStepperRow), whose controls take priority over a
  // drag that starts under them.
  topRow?: ReactNode;
  // 'direct' is the original behavior (touching the ring sets BPM to that
  // angle). 'relative' leaves a touchdown alone and turns the thumb by the
  // finger's movement x dragGain -- see relativeDrag.ts. doubleTapSet, in
  // relative mode only, makes a double-tap jump to the tapped angle.
  dragMode: DialDragMode;
  doubleTapSet: boolean;
  // The double-tap cues, relative mode + doubleTapSet only: after a single tap
  // the ring arc stays in its touched (dark) color for as long as the
  // double-tap window is open, and -- if fewer than DOUBLE_TAP_HINT_MAX have
  // been shown -- a "Double-tap sets BPM" toast follows when the window closes
  // with no second tap. A successful double-tap retires the toast for good.
  doubleTapHints: boolean;
  doubleTapHintsShown: number;
  onDoubleTapHintsShownChange: (shown: number) => void;
  // How long the second tap has to land within (DOUBLE_TAP_GAP_MIN_MS..MAX_MS
  // in relativeDrag.ts) -- also how long the ripple stays visibly open, since
  // both come from the same timer below.
  doubleTapGapMs: number;
  // A double-tap lands on the M.M. tick nearest the touch (by angle) instead
  // of the raw BPM, with a "Double-tap MM snap On" toast above the touch. Relative
  // mode + doubleTapSet only, like the other double-tap options.
  doubleTapSnapMM?: boolean;
  // How many snap toasts have been shown; the toast retires at SNAP_TOAST_MAX
  // (relativeDrag.ts). Persisted, reset by Restore Defaults.
  snapToastsShown?: number;
  onSnapToastsShownChange?: (shown: number) => void;
  dragGain: number;
  // True while the BPM row's Minus/Plus hold-to-skip-MM is actively
  // repeating (useHoldToSkipMM.ts's isHolding, owned by MainScreen.tsx --
  // the dial and BpmStepperRow are siblings under it, not parent/child, so
  // it has to come in as a prop rather than being read directly). Colors
  // the ring the same as a real-time drag (see progressClassName below) --
  // product direction (2026-09-22): the two are similar BPM-adjustment
  // behaviors, and the shared color reinforces that holding the stepper is
  // an option, the same way the color already reads as "actively adjusting
  // BPM" during a drag.
  stepperHoldActive?: boolean;
  // Increments on every individual MM skip while holding (useHoldToSkipMM's
  // skipPulseId). Layered on top of stepperHoldActive above (product
  // direction, 2026-09-22): the steady active color says "I'm in
  // hold-to-skip mode," and this triggers a brief brighter flash each time
  // a skip actually happens on top of it -- "I'm in this mode" plus "a
  // change just happened," rather than one replacing the other.
  stepperSkipPulseId?: number;
  debugOverlay?: boolean;
  onDebugInfoChange?: (info: DialDebugInfo) => void;
}

export function BPMDial({
  bpm,
  look,
  onChange,
  tapSession,
  tapActiveSize,
  onTap,
  tapButtonRef,
  dialTickSpacing,
  dialCutoutPercent,
  noStartRadius,
  outerStartRadius,
  topRow,
  dragMode,
  doubleTapSet,
  doubleTapHints,
  doubleTapHintsShown,
  onDoubleTapHintsShownChange,
  doubleTapGapMs,
  doubleTapSnapMM = false,
  snapToastsShown = 0,
  onSnapToastsShownChange,
  dragGain,
  stepperHoldActive = false,
  stepperSkipPulseId = 0,
  debugOverlay = false,
  onDebugInfoChange,
}: BPMDialProps) {
  const tapTitle = useShortcutTitle('Tap tempo', 'tap');
  const svgRef = useRef<SVGSVGElement | null>(null);
  const clusterRef = useRef<HTMLDivElement | null>(null);
  const progressPathRef = useRef<SVGPathElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const historyRef = useRef<HistoryEntry[]>([]);
  const gestureRef = useRef<RelativeGesture | null>(null);
  const lastTapRef = useRef<TapRecord | null>(null);

  // Double-tap cues (see the doubleTapHints prop): the ripple below, plus the
  // "Double-tap sets BPM" toast.
  const [hintToast, setHintToast] = useState(false);
  const armTimerRef = useRef<number | undefined>(undefined);
  const toastTimerRef = useRef<number | undefined>(undefined);
  // The window-closing timer outlives the render that started it, so it reads
  // the latest count through a ref.
  const hintsShownRef = useRef(doubleTapHintsShown);
  const onHintsShownChangeRef = useRef(onDoubleTapHintsShownChange);
  useEffect(() => {
    hintsShownRef.current = doubleTapHintsShown;
    onHintsShownChangeRef.current = onDoubleTapHintsShownChange;
  }, [doubleTapHintsShown, onDoubleTapHintsShownChange]);

  // The ripple ("hole") that opens at a qualifying single tap (see
  // RIPPLE_CLOSE_MS/RIPPLE_CANCEL_MS in relativeDrag.ts and
  // .bpm-dial__ripple* in BPMDial.css). `id` lets a stale timer recognize
  // it's no longer talking about the ripple it was scheduled for, after a
  // newer one replaced it. rippleRef mirrors the state SYNCHRONOUSLY (written
  // at the same call site as setRipple, not via a useEffect) so a same-tick
  // read -- e.g. a real double-tap's second pointerdown cancelling the first
  // tap's still-open ripple -- never sees a stale value while React's
  // effects are still pending.
  const [ripple, setRipple] = useState<RippleState | null>(null);
  const rippleRef = useRef<RippleState | null>(null);
  const applyRipple = useCallback((next: RippleState | null) => {
    rippleRef.current = next;
    setRipple(next);
  }, []);
  const rippleIdRef = useRef(0);
  // Deliberately its own ref, cleared only by cancelRipple/the ripple's own
  // phase timers (never by clearHintTimers) -- clearHintTimers runs on every
  // new touch, including the very one whose onPointerDown just called
  // cancelRipple() and scheduled this timer a moment earlier; if it swept
  // this ref too, that fresh cancel-phase cleanup would be cancelled before
  // it could ever fire, leaving the ripple stuck at --cancel forever. Only
  // unmount needs to sweep it, via its own effect below.
  const rippleClearTimerRef = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(rippleClearTimerRef.current), []);

  // The "Double-tap MM snap On" toast (doubleTapSnapMM): where to show it
  // (SVG units, like the ripple) and the value it's for -- dragging on to a
  // different BPM dismisses it, as does the next touch.
  const [snapToast, setSnapToast] = useState<{ id: number; x: number; y: number } | null>(null);
  const snapValueRef = useRef<number | null>(null);
  const snapTimerRef = useRef<number | undefined>(undefined);
  // Read by the pointerdown handler, which shouldn't be rebuilt per count.
  const snapToastsShownRef = useRef(snapToastsShown);
  const onSnapToastsShownChangeRef = useRef(onSnapToastsShownChange);
  useEffect(() => {
    snapToastsShownRef.current = snapToastsShown;
    onSnapToastsShownChangeRef.current = onSnapToastsShownChange;
  }, [snapToastsShown, onSnapToastsShownChange]);
  useEffect(() => () => window.clearTimeout(snapTimerRef.current), []);
  const hideSnapToast = useCallback(() => {
    if (snapValueRef.current === null) return;
    snapValueRef.current = null;
    window.clearTimeout(snapTimerRef.current);
    setSnapToast(null);
  }, []);

  const clearHintTimers = useCallback(() => {
    window.clearTimeout(armTimerRef.current);
    window.clearTimeout(toastTimerRef.current);
  }, []);
  useEffect(() => clearHintTimers, [clearHintTimers]);

  // Any other tap, double-tap or drag starting anywhere on the dial cluster
  // (including a button press) cuts a live ripple to a fast fade instead of
  // letting it finish naturally -- called unconditionally at the top of
  // onPointerDown, before the interactive-target/drag-mode branching.
  const cancelRipple = useCallback(() => {
    const current = rippleRef.current;
    if (!current || current.phase === 'cancel') return;
    window.clearTimeout(rippleClearTimerRef.current);
    const id = current.id;
    applyRipple({ ...current, phase: 'cancel' });
    rippleClearTimerRef.current = window.setTimeout(() => {
      if (rippleRef.current && rippleRef.current.id === id) applyRipple(null);
    }, RIPPLE_CANCEL_MS);
  }, [applyRipple]);

  const cutoutDegrees = 360 * dialCutoutPercent;
  const startAngle = 90 + cutoutDegrees / 2;
  const sweep = 360 - cutoutDegrees;
  const endAngle = startAngle + sweep;

  const anchors = useMemo(
    () => buildTickAnchors(startAngle, sweep, dialTickSpacing),
    [startAngle, sweep, dialTickSpacing],
  );
  const labeledTicks = LABELED_MM_TICKS;
  // Always on: a small, unlabeled tick every other BPM across 76-240 (see
  // dialGeometry.ts's SUBTICK_BPMS). Was a Settings > Advanced toggle
  // before being hardcoded on.
  const subtickAnchors = useMemo(
    () => SUBTICK_BPMS.map((bpm) => ({ bpm, angle: bpmToAngle(bpm, anchors) })),
    [anchors],
  );

  const pointerVector = useCallback((e: ReactPointerEvent<HTMLDivElement>): PointerVector => {
    const rect = svgRef.current!.getBoundingClientRect();
    const scale = SIZE / rect.width;
    const x = (e.clientX - rect.left) * scale - CENTER;
    const y = (e.clientY - rect.top) * scale - CENTER;
    let angleDeg = (Math.atan2(y, x) * 180) / Math.PI;
    if (angleDeg < 0) angleDeg += 360;
    return { x, y, radius: Math.hypot(x, y), angleDeg };
  }, []);

  // Direct-angle mapping: every pointer event recomputes the value from
  // where the finger is right now, rather than accumulating a delta from the
  // last event -- so the thumb always sits exactly under the touch point.
  const liveValueFromVector = useCallback(
    (v: PointerVector): number => clampBpm(angleToBpm(v.angleDeg, anchors, startAngle, endAngle)),
    [anchors, startAngle, endAngle],
  );

  const reportDebug = useCallback(
    (
      event: DialDebugInfo['event'],
      v: PointerVector,
      value: number,
      beyondRing: boolean,
      release?: DialDebugInfo['release'],
      extra?: Partial<DialDebugInfo>,
    ) => {
      if (!debugOverlay || !onDebugInfoChange) return;
      onDebugInfoChange({
        event,
        dragging: event !== 'up' && event !== 'cancel',
        x: v.x,
        y: v.y,
        radius: v.radius,
        angleDeg: v.angleDeg,
        liveBpm: value,
        historyLength: historyRef.current.length,
        inNoStartZone: v.radius <= noStartRadius,
        beyondRing,
        release,
        ...extra,
      });
    },
    [debugOverlay, onDebugInfoChange, noStartRadius],
  );

  const pushHistory = useCallback((entry: HistoryEntry) => {
    const history = historyRef.current;
    history.push(entry);
    while (history.length > 1 && entry.t - history[0].t > HISTORY_MAX_AGE_MS) {
      history.shift();
    }
  }, []);

  // The release-jitter correction (see RELEASE_LOOKBACK_MS above), shared by
  // both drag modes: if the finger had already paused within
  // RELEASE_DEADZONE_PX of where it lifted, commit the value from before the
  // lift-off wobble instead of the raw final one.
  const resolveRelease = useCallback(
    (v: PointerVector, finalValue: number, now: number) => {
      const history = historyRef.current;
      let settled: HistoryEntry | null = null;
      let settledSource: NonNullable<DialDebugInfo['release']>['settledSource'] = 'none';
      for (let i = history.length - 1; i >= 0; i--) {
        if (now - history[i].t >= RELEASE_LOOKBACK_MS) {
          settled = history[i];
          settledSource = 'lookback';
          break;
        }
      }
      // No sample was genuinely old enough -- the whole gesture was
      // shorter than the lookback window. Rather than skip the check
      // entirely (leaving a quick release with zero protection), fall back
      // to the oldest sample still buffered, down to the pointerdown
      // sample itself for a very brief touch.
      if (!settled && history.length > 0) {
        settled = history[0];
        settledSource = 'gesture-start';
      }
      const diffPx = settled ? Math.hypot(v.x - settled.x, v.y - settled.y) : null;
      const usedSettled = settled !== null && diffPx !== null && diffPx <= RELEASE_DEADZONE_PX;
      const committedValue = usedSettled ? (settled as HistoryEntry).bpm : finalValue;
      const release: NonNullable<DialDebugInfo['release']> = {
        finalBpm: finalValue,
        settledBpm: settled?.bpm ?? null,
        diffPx,
        committedBpm: committedValue,
        source: usedSettled ? 'settled' : 'final',
        settledSource,
      };
      return { committedValue, release };
    },
    [],
  );

  // Relative mode: one pointer sample -> the thumb's new BPM.
  const relativeValue = useCallback(
    (g: RelativeGesture, v: PointerVector): number => {
      g.rel = advanceRelativeDrag(
        g.rel,
        { angleDeg: v.angleDeg, radius: v.radius, distFromDown: Math.hypot(v.x - g.downX, v.y - g.downY) },
        dragGain,
        startAngle,
        endAngle,
      );
      return clampBpm(angleToBpm(g.rel.thumbAngle, anchors, startAngle, endAngle));
    },
    [dragGain, startAngle, endAngle, anchors],
  );

  const onPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      // Any new touch on the cluster -- a control, a fresh tap, a double-tap
      // or a drag -- cancels a live ripple, regardless of what it turns out
      // to be. Checked before the interactive-target return below.
      cancelRipple();
      hideSnapToast();
      // A control under the finger owns the touch (see INTERACTIVE_SELECTOR).
      if (isInteractiveTarget(e.target)) return;
      const v = pointerVector(e);
      const beyondRing = v.radius > outerStartRadius;

      if (dragMode === 'relative') {
        // Only the first finger steers; a second finger or a palm can't take
        // the gesture over. A touchdown changes NOTHING here (that's the
        // point of this mode), so unlike direct mode there's no no-start
        // zone: a near-miss on the Tap button is harmless.
        if (!e.isPrimary) return;
        if (beyondRing) {
          reportDebug('down', v, bpm, true, undefined, { mode: 'relative' });
          return;
        }
        try {
          e.currentTarget.setPointerCapture(e.pointerId);
        } catch {
          // Ignored, same as direct mode below.
        }
        const now = performance.now();
        let value = bpm;
        // The second tap of a double-tap jumps straight to where it landed
        // (on pointerdown, so it feels instant), then carries on as an
        // ordinary drag from there -- with the thumb under the finger, that's
        // today's direct feel. Still kept out of the center's no-start zone so
        // a near-miss on Tap can't set the tempo.
        const doubleTap =
          doubleTapSet && v.radius >= noStartRadius && isSecondTap(lastTapRef.current, now, v.x, v.y, doubleTapGapMs);
        // A new touch closes the cue window and dismisses the toast.
        clearHintTimers();
        setHintToast(false);
        if (doubleTap) {
          value = liveValueFromVector(v);
          if (doubleTapSnapMM) {
            value = nearestMMTickByAngle(value, anchors);
            // Above the double-tap itself, where the eye already is (it
            // was once drawn at the snapped tick, then under the BPM number;
            // both felt disconnected from the tap).
            // Only the first SNAP_TOAST_MAX snaps get the toast.
            const shown = snapToastsShownRef.current;
            if (shown < SNAP_TOAST_MAX) {
              snapToastsShownRef.current = shown + 1;
              onSnapToastsShownChangeRef.current?.(shown + 1);
              snapValueRef.current = value;
              setSnapToast((prev) => ({ id: (prev?.id ?? 0) + 1, x: CENTER + v.x, y: CENTER + v.y }));
              window.clearTimeout(snapTimerRef.current);
              snapTimerRef.current = window.setTimeout(hideSnapToast, SNAP_TOAST_MS);
            }
          }
          onChange(value);
          // They've found it: no more toasts.
          if (hintsShownRef.current < DOUBLE_TAP_HINT_MAX) onHintsShownChangeRef.current(DOUBLE_TAP_HINT_MAX);
        }
        lastTapRef.current = null;
        gestureRef.current = {
          rel: startRelativeDrag(bpmToAngle(value, anchors)),
          downT: now,
          downX: v.x,
          downY: v.y,
          doubleTap,
        };
        historyRef.current = [{ t: now, bpm: value, x: v.x, y: v.y }];
        setDragging(true);
        reportDebug('down', v, value, false, undefined, {
          mode: 'relative',
          thumbAngle: gestureRef.current.rel.thumbAngle,
          travel: 0,
          touch: doubleTap ? 'double-tap' : undefined,
        });
        return;
      }

      // Too close to center -- likely a near-miss on the Tap button (which
      // sits there already) rather than an intentional dial touch. Don't
      // start a drag OR a tap at all; the user can lift and retry closer to
      // the ring. Doesn't affect an already-started drag moving back
      // through here -- see onPointerMove.
      if (v.radius < noStartRadius) {
        reportDebug('down', v, bpm, beyondRing);
        return;
      }
      // Past the ring's actual visual edge -- likely a mis-tap near the
      // BPM row above or the empty corners that missed its target, not an
      // intentional grab at the ring. See outerStartRadius's own comment.
      if (beyondRing) {
        reportDebug('down', v, bpm, true);
        return;
      }
      try {
        // Keeps the drag tracked even if the finger slides off the SVG
        // before releasing. Guarded: setPointerCapture can throw
        // NotFoundError if there's no active pointer session at this
        // exact instant -- confirmed reproducible even for an otherwise
        // valid on-ring touchdown (see BpmStepperRow's stepper buttons,
        // which hit the same thing) -- letting that abort the rest of
        // this handler would make an entirely legitimate touch on the
        // ring silently do nothing.
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignored -- the drag below still starts either way.
      }
      setDragging(true);
      const value = liveValueFromVector(v);
      historyRef.current = [{ t: performance.now(), bpm: value, x: v.x, y: v.y }];
      onChange(value);
      reportDebug('down', v, value, false);
    },
    [
      pointerVector,
      liveValueFromVector,
      onChange,
      reportDebug,
      noStartRadius,
      outerStartRadius,
      bpm,
      dragMode,
      doubleTapSet,
      doubleTapGapMs,
      doubleTapSnapMM,
      anchors,
      clearHintTimers,
      cancelRipple,
      hideSnapToast,
    ],
  );

  const onPointerMove = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (dragMode === 'relative') {
        const g = gestureRef.current;
        if (!g || !e.isPrimary) return;
        const v = pointerVector(e);
        const value = relativeValue(g, v);
        pushHistory({ t: performance.now(), bpm: value, x: v.x, y: v.y });
        if (snapValueRef.current !== null && value !== snapValueRef.current) hideSnapToast();
        onChange(value);
        reportDebug('move', v, value, v.radius > outerStartRadius, undefined, {
          mode: 'relative',
          thumbAngle: g.rel.thumbAngle,
          travel: g.rel.travel,
        });
        return;
      }
      if (!dragging) return;
      const v = pointerVector(e);
      const beyondRing = v.radius > outerStartRadius;
      // Once a drag has started, it's free to move anywhere -- including
      // back through the center's no-start zone, or past the outer ring --
      // since those radii only gate *starting* a gesture (see
      // onPointerDown), never one already in progress.
      const value = liveValueFromVector(v);
      pushHistory({ t: performance.now(), bpm: value, x: v.x, y: v.y });
      onChange(value);
      reportDebug('move', v, value, beyondRing);
    },
    [
      hideSnapToast,
      dragMode,
      dragging,
      outerStartRadius,
      pointerVector,
      liveValueFromVector,
      relativeValue,
      pushHistory,
      onChange,
      reportDebug,
    ],
  );

  const onPointerUp = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      if (dragMode === 'relative') {
        const g = gestureRef.current;
        if (!g || !e.isPrimary) return;
        const v = pointerVector(e);
        const now = performance.now();
        const finalValue = relativeValue(g, v);
        const { committedValue, release } = resolveRelease(v, finalValue, now);
        onChange(committedValue);
        // A short touch that barely moved is a tap: it never turned the thumb
        // (see DRAG_SLOP_PX), and it's the first half of a possible
        // double-tap. The second half of one doesn't start another.
        const isTap = !g.doubleTap && qualifiesAsTap(now - g.downT, g.rel.travel);
        lastTapRef.current = doubleTapSet && isTap ? { t: now, x: v.x, y: v.y } : null;
        if (doubleTapSet && doubleTapHints && isTap) {
          // Phase 1: open at the tap point and sit there while the double-tap
          // window is open (see .bpm-dial__ripple--open).
          const id = ++rippleIdRef.current;
          window.clearTimeout(rippleClearTimerRef.current);
          applyRipple({ id, x: v.x, y: v.y, phase: 'open' });
          window.clearTimeout(armTimerRef.current);
          armTimerRef.current = window.setTimeout(() => {
            // Phase 2: the window closed with no second tap -- shrink shut
            // and fade out (--closing), then remove it once that finishes.
            // Guarded by id in case a newer ripple already replaced this one.
            if (rippleRef.current && rippleRef.current.id === id) {
              applyRipple({ ...rippleRef.current, phase: 'closing' });
            }
            rippleClearTimerRef.current = window.setTimeout(() => {
              if (rippleRef.current && rippleRef.current.id === id) applyRipple(null);
            }, RIPPLE_CLOSE_MS);
            const shown = hintsShownRef.current;
            if (shown >= DOUBLE_TAP_HINT_MAX) return;
            onHintsShownChangeRef.current(shown + 1);
            setHintToast(true);
            window.clearTimeout(toastTimerRef.current);
            toastTimerRef.current = window.setTimeout(() => setHintToast(false), DOUBLE_TAP_HINT_TOAST_MS);
          }, doubleTapGapMs);
        }
        reportDebug('up', v, committedValue, v.radius > outerStartRadius, release, {
          mode: 'relative',
          thumbAngle: g.rel.thumbAngle,
          travel: g.rel.travel,
          touch: g.doubleTap ? 'double-tap' : isTap ? 'tap' : 'drag',
        });
        gestureRef.current = null;
        setDragging(false);
        return;
      }
      if (!dragging) return;
      const v = pointerVector(e);
      const beyondRing = v.radius > outerStartRadius;
      const finalValue = liveValueFromVector(v);
      const { committedValue, release } = resolveRelease(v, finalValue, performance.now());
      onChange(committedValue);
      reportDebug('up', v, committedValue, beyondRing, release);
      setDragging(false);
    },
    [
      dragMode,
      dragging,
      doubleTapSet,
      doubleTapHints,
      doubleTapGapMs,
      outerStartRadius,
      pointerVector,
      liveValueFromVector,
      relativeValue,
      resolveRelease,
      onChange,
      reportDebug,
      applyRipple,
    ],
  );

  const onPointerCancel = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      const v = pointerVector(e);
      reportDebug('cancel', v, bpm, v.radius > outerStartRadius);
      gestureRef.current = null;
      lastTapRef.current = null;
      setDragging(false);
    },
    [pointerVector, reportDebug, bpm, outerStartRadius],
  );

  // The arc's touched (dark) color while a finger is actually down -- real-
  // time drag feedback -- or while the Minus/Plus hold-to-skip-MM is
  // repeating (stepperHoldActive, see its own prop comment). A released tap
  // no longer touches it (see the ripple above/below instead).
  const progressClassName = [
    'bpm-dial__progress',
    look.arcStrong && 'bpm-dial__progress--strong',
    (dragging || stepperHoldActive) && 'bpm-dial__progress--active',
  ]
    .filter(Boolean)
    .join(' ');

  // Retriggers the flash CSS animation (.bpm-dial__progress--skip-flash,
  // BPMDial.css) on every individual MM skip while holding -- see
  // stepperSkipPulseId's own prop comment. Re-applying the SAME class name
  // doesn't replay a CSS animation on its own, so this removes it, forces a
  // reflow, then re-adds it -- the standard vanilla technique for that,
  // done imperatively here (rather than a key-based remount, the ripple's
  // own approach below) since this needs to retrigger *in place* on a
  // persistent element without disturbing its other attributes. Guarded
  // against firing on mount: 0 is skipPulseId's own initial value, not a
  // real first skip.
  const prevSkipPulseIdRef = useRef(stepperSkipPulseId);
  useEffect(() => {
    if (stepperSkipPulseId === prevSkipPulseIdRef.current) return;
    prevSkipPulseIdRef.current = stepperSkipPulseId;
    retriggerClass(progressPathRef.current, 'bpm-dial__progress--skip-flash');
  }, [stepperSkipPulseId]);

  // The same technique for the moment a tap session first sets the BPM.
  const prevSetPulseIdRef = useRef(tapSession.setPulseId);
  useEffect(() => {
    if (tapSession.setPulseId === prevSetPulseIdRef.current) return;
    prevSetPulseIdRef.current = tapSession.setPulseId;
    retriggerClass(progressPathRef.current, 'bpm-dial__progress--set-flash');
  }, [tapSession.setPulseId]);

  const currentAngle = bpmToAngle(bpm, anchors);
  const thumb = polar(CENTER, CENTER, TRACK_RADIUS, currentAngle);
  const thumbGeo = thumbGeometry(dragging);

  // iOS Safari kept showing its zoom view on a double-tap-and-hold here even
  // with touch-action: none, so also cancel the touch itself (React's own
  // touchstart is passive, so this has to be a native, non-passive listener)
  // and Safari's gesture events. Controls are left alone (they need their own
  // taps and clicks), and a cancelled touchstart still delivers pointer events.
  useEffect(() => {
    const el = clusterRef.current;
    if (!el) return;
    const onTouchStart = (e: TouchEvent) => {
      if (!isInteractiveTarget(e.target)) e.preventDefault();
    };
    const cancel = (e: Event) => e.preventDefault();
    el.addEventListener('touchstart', onTouchStart, { passive: false });
    el.addEventListener('gesturestart', cancel);
    el.addEventListener('gesturechange', cancel);
    return () => {
      el.removeEventListener('touchstart', onTouchStart);
      el.removeEventListener('gesturestart', cancel);
      el.removeEventListener('gesturechange', cancel);
    };
  }, []);

  return (
    <div
      ref={clusterRef}
      className={debugOverlay ? 'main-screen__dial-cluster main-screen__dial-cluster--debug' : 'main-screen__dial-cluster'}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onPointerCancel={onPointerCancel}
    >
      {topRow}
      <div className="bpm-dial">
        <div className="bpm-dial__ring">
          <svg
            ref={svgRef}
            viewBox={`0 0 ${SIZE} ${SIZE}`}
            className={debugOverlay ? 'bpm-dial__svg bpm-dial__svg--debug' : 'bpm-dial__svg'}
          >
            <path className="bpm-dial__track" d={arcPath(CENTER, CENTER, TRACK_RADIUS, startAngle, endAngle)} />
            <path
              ref={progressPathRef}
              className={progressClassName}
              d={arcPath(CENTER, CENTER, TRACK_RADIUS, startAngle, currentAngle)}
            />

            {anchors.map(({ bpm: tick, angle }) => {
              const isLabeled = labeledTicks.has(tick);
              const innerRadius = TICK_OUTER_RADIUS - (isLabeled ? 16 : 9);
              const p0 = polar(CENTER, CENTER, TICK_OUTER_RADIUS, angle);
              const p1 = polar(CENTER, CENTER, innerRadius, angle);
              return (
                <line
                  key={tick}
                  x1={p0.x}
                  y1={p0.y}
                  x2={p1.x}
                  y2={p1.y}
                  className={isLabeled ? 'bpm-dial__tick bpm-dial__tick--major' : 'bpm-dial__tick'}
                />
              );
            })}

            {subtickAnchors.map(({ bpm: tick, angle }) => {
              const p0 = polar(CENTER, CENTER, TICK_OUTER_RADIUS, angle);
              const p1 = polar(CENTER, CENTER, TICK_OUTER_RADIUS - 5, angle);
              return (
                <line
                  key={`sub-${tick}`}
                  x1={p0.x}
                  y1={p0.y}
                  x2={p1.x}
                  y2={p1.y}
                  className="bpm-dial__tick bpm-dial__tick--sub"
                />
              );
            })}

            {anchors
              .filter(({ bpm: tick }) => labeledTicks.has(tick))
              .map(({ bpm: tick, angle }) => {
                const p = polar(CENTER, CENTER, TICK_OUTER_RADIUS - 32, angle);
                return (
                  <text
                    key={tick}
                    x={p.x}
                    y={p.y}
                    textAnchor="middle"
                    dominantBaseline="middle"
                    className="bpm-dial__tick-label"
                  >
                    {tick}
                  </text>
                );
              })}

            {look.thumbGap &&
              (look.thumbGapHigherOnly ? (
                // BPM rises with the angle, so the higher side is the half
                // from the outward radius (currentAngle) round to the inward
                // one (+180): the filled arc behind stays joined to the thumb.
                <path
                  d={arcPath(thumb.x, thumb.y, thumbGeo.r, currentAngle, currentAngle + 180)}
                  strokeWidth={thumbGeo.haloWidth}
                  className="bpm-dial__thumb-halo bpm-dial__thumb-halo--half"
                />
              ) : (
                <circle
                  cx={thumb.x}
                  cy={thumb.y}
                  r={thumbGeo.r}
                  strokeWidth={thumbGeo.haloWidth}
                  className="bpm-dial__thumb-halo"
                />
              ))}
            <circle
              cx={thumb.x}
              cy={thumb.y}
              r={thumbGeo.r}
              strokeWidth={thumbGeo.stroke}
              className={look.thumbFilled ? 'bpm-dial__thumb bpm-dial__thumb--filled' : 'bpm-dial__thumb'}
            />

            {/* Settings > Advanced > Debug Drag Overlay: shades where a touch can
                START a dial gesture -- a circle of outerStartRadius around the
                center (the SVG is allowed to overflow while this is on, so a
                radius past its own square still shows). The pointer handlers
                live on the whole dial cluster, but a touch outside this circle,
                or on any button (Play/Stop, -/+, BPM number, Tap), doesn't start
                anything. Inside the two boundary circles drawn below (the center
                no-start zone and the outer edge) it can. pointer-events: none so
                it never affects the actual drag, only shows it. */}
            {debugOverlay && <circle cx={CENTER} cy={CENTER} r={outerStartRadius} className="bpm-dial__debug-hit-area" />}

            {/* Boundary of noStartRadius (Settings > Advanced > No-Start
                Radius) -- a touchdown inside this circle never starts a tap
                or a drag; a drag already in progress is completely
                unaffected passing through it. Drawn on top of the hit-area
                shading so the boundary itself is visible for tuning. */}
            {debugOverlay && (
              <circle
                cx={CENTER}
                cy={CENTER}
                r={noStartRadius}
                className={
                  dragMode === 'relative'
                    ? 'bpm-dial__debug-no-start bpm-dial__debug-no-start--outline'
                    : 'bpm-dial__debug-no-start'
                }
              />
            )}

            {/* Relative mode: inside this circle the finger's angle is too
                unstable to steer with, so the thumb ignores it (see
                RELATIVE_MIN_RADIUS in relativeDrag.ts). */}
            {debugOverlay && dragMode === 'relative' && (
              <circle cx={CENTER} cy={CENTER} r={RELATIVE_MIN_RADIUS} className="bpm-dial__debug-min-radius" />
            )}

            {/* Boundary of outerStartRadius -- a touchdown outside this circle
                never starts a drag (likely a mis-tap near the Tap/-/+ row
                rather than a grab at the ring), but unlike the no-start zone,
                an already-started drag is free to stray past it. */}
            {debugOverlay && (
              <circle cx={CENTER} cy={CENTER} r={outerStartRadius} className="bpm-dial__debug-outer-bound" />
            )}
          </svg>

          {/* Double-tap ripple (see .bpm-dial__ripple* in BPMDial.css and the
              ripple state above): a real DOM element like .bpm-dial__bpm-
              label below, positioned from the tap's SVG-local x/y (offset
              from center, same units as pointerVector) as a % of this ring
              box. key={ripple.id} forces a fresh element per ripple, so a
              brand-new tap's open never inherits an old one's mid-
              transition state. */}
          {ripple && (
            <div
              key={ripple.id}
              className={`bpm-dial__ripple bpm-dial__ripple--${ripple.phase}`}
              style={{ left: `${50 + (ripple.x / SIZE) * 100}%`, top: `${50 + (ripple.y / SIZE) * 100}%` }}
            />
          )}

          {/* "Double-tap MM snap On" (doubleTapSnapMM), just above where the
              double-tap landed, clear of the finger. Pulled in from the sides
              so it can't hang off the screen next to 40 or 240. */}
          {snapToast && (
            <div
              key={snapToast.id}
              className="bpm-dial__tap-toast bpm-dial__snap-toast"
              role="status"
              style={{
                left: `${(Math.min(SIZE - SNAP_TOAST_EDGE, Math.max(SNAP_TOAST_EDGE, snapToast.x)) / SIZE) * 100}%`,
                top: `${(snapToast.y / SIZE) * 100}%`,
              }}
            >
              Double-tap
              <br />
              MM snap On
            </div>
          )}

          {/* Centered above the Tap button, roughly midway between it and the
              ring's labeled tick numbers (which all sit at a fixed radius --
              see the "- 32" in the labeled-tick <text> block above -- so this
              fixed position stays clear of them regardless of dialTickSpacing,
              even when a label lands right at the top). Moved here from
              BpmStepperRow, which used to carry it next to the BPM number
              itself. */}
          <div
            className={tapSession.active ? 'bpm-dial__bpm-label bpm-dial__bpm-label--hidden' : 'bpm-dial__bpm-label'}
            aria-hidden="true"
          >
            BPM
          </div>

          {/* Sits on top of the ring's own drag/tap handling as a real DOM
              element layered above the svg, so it never triggers the ring's
              own pointer handlers the way the old in-svg hit-circle needed
              stopPropagation to avoid. Play/Stop used to live here; it moved
              up into BpmStepperRow, leaving this center spot for Tap. */}
          <div className="bpm-dial__tap-wrap">
            {tapSession.active ? (
              <div className="bpm-dial__tap-toast bpm-dial__hint-toast" role="status">
                {tapSession.tapsToGo > 0 ? `${tapSession.tapsToGo} more to set BPM` : 'Taps now updating BPM'}
              </div>
            ) : (
              hintToast && (
                <div className="bpm-dial__tap-toast bpm-dial__hint-toast" role="status">
                  Double-tap sets BPM
                </div>
              )
            )}
            <button
              ref={tapButtonRef}
              type="button"
              title={tapTitle}
              aria-label="Tap tempo"
              className={[
                'bpm-dial__tap-btn',
                tapSession.active && 'bpm-dial__tap-btn--active',
                tapSession.live && 'bpm-dial__tap-btn--live',
              ]
                .filter(Boolean)
                .join(' ')}
              style={{ '--tap-active-size': `${tapActiveSize}px` } as CSSProperties}
              // Taps on pointerdown, for the smallest touch-to-click gap; the
              // click only gives iOS Safari the completed-gesture resume() it
              // needs (CLAUDE.md "AudioContext autoplay unlock").
              onPointerDown={(e) => {
                if (e.button !== 0) return;
                e.preventDefault();
                onTap(e.timeStamp);
              }}
              onClick={() => void resumeAudioContext()}
            >
              {tapSession.tapPulseId > 0 && <span key={tapSession.tapPulseId} className="bpm-dial__tap-flash" />}
              <span className="bpm-dial__tap-label">Tap</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
