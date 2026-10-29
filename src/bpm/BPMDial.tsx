import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { thumbGeometry } from './dialLook';
import type { PointerEvent as ReactPointerEvent, ReactNode, RefObject } from 'react';
import { resumeAudioContext } from '../audio/audioEngine';
import type { TapSessionState } from './useTapSession';
import { clampBpm } from './constants';
import { angleToBpm, bpmToAngle, buildTickAnchors, DIAL_TICK_SPACING, LABELED_MM_TICKS, SUBTICK_BPMS } from './dialGeometry';
import {
  advanceRelativeDrag,
  qualifiesAsTap,
  RELATIVE_MIN_RADIUS,
  startRelativeDrag,
  type RelativeDragState,
} from './relativeDrag';
import { useShortcutTitle } from '../keyboard/shortcutHints';
import './BPMDial.css';

// Dial geometry: a near-full circle with a gap at the bottom, gauge-style,
// so a user never has to drag all the way around. 0deg = 3 o'clock, 90deg =
// 6 o'clock, increasing clockwise. The gap is centered on 90deg (6 o'clock).
const SIZE = 320;
// The gap's size, as a fraction of the full circle. Fixed at 9% (2026-09-25,
// was the Settings > Advanced > BPM Dial > Dial Cutout slider, 4-50%): picked
// for the look after on-device tuning in the 7-10% range. It barely affects
// drag precision -- 7% vs 10% is ~3% more thumb turn per BPM (1.67 vs 1.61
// deg at 120, ~0.1px of ring), far less than the tick spacing (2.8 deg/BPM at
// 60 vs 1.2 at 160+, DIAL_TICK_SPACING). BPMDial.css's negative margins are tuned
// against the ring's blank space at this size; re-tune them if it changes.
const DIAL_CUTOUT_FRACTION = 0.09;

// In the dial's 320-unit viewBox, from on-device testing; a Settings >
// Advanced > BPM Dial slider until locked 2026-10-12 (a saved value is
// ignored). (NO_START_RADIUS, which kept a double-tap's second tap from
// setting the BPM near Play/Stop, went with the double-tap, 2026-10-28.)
// A touch can only START a drag (or tap) within OUTER_START_RADIUS of center.
// It exceeds the SVG's own 160-unit half-width; see INTERACTIVE_SELECTOR for
// why that's safe. The original was 140 (just past the ring's edge).
const OUTER_START_RADIUS = 178;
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
// area a touch can start a drag in (OUTER_START_RADIUS; the yellow dotted
// circle in Debug Drag Overlay) can be bigger than the SVG. That makes "which control owns this touch" an explicit
// rule instead of a stacking accident: a touch that lands on any of these
// (Play/Stop, the -/+ rocker, the BPM number that opens the keypad, Tap, at
// either size) belongs to that control and never starts a drag, however large
// the circle is. OUTER_START_RADIUS only gates the *start* of a drag (see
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
}

interface PointerVector {
  x: number;
  y: number;
  radius: number;
  angleDeg: number;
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
  // True past OUTER_START_RADIUS -- informational for move/up/cancel (an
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
  thumbAngle?: number;
  // Farthest the finger has been from touchdown; the thumb only starts to
  // turn once this passes DRAG_SLOP_PX, and a "tap" never gets there.
  travel?: number;
  // How the touch that just ended was classified ('up' only).
  touch?: 'tap' | 'drag';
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
  onChange: (bpm: number) => void;
  // The Tap button in the bottom-left corner (useTapSession.ts, owned by
  // MainScreen): onTap on every pointerdown. While a session is active the
  // button grows from its corner into a bigger rounded rectangle (Settings >
  // tap-active-* in MainScreen.css) -- a bigger
  // target, and the sign a session is on -- with a toast above it counting
  // down the taps before the BPM is set. tapButtonRef lets the session tell
  // Tap from other controls.
  tapSession: TapSessionState;
  // `at`: the press's own event timestamp (performance.now()'s clock).
  onTap: (at: number) => void;
  tapButtonRef?: RefObject<HTMLButtonElement | null>;
  // Rendered inside the same gesture surface, whose controls take priority
  // over a drag that starts under them (INTERACTIVE_SELECTOR): the BPM/Sound
  // row above the ring (BpmSoundRow), Play/Stop in the ring's center, - and +
  // in the top corners and the volume button in the bottom-right corner (the
  // bottom-left is Tap's, drawn here; the two have swapped sides on
  // 2026-10-01 and back on 2026-10-06). Placed over the ring's square box.
  topRow?: ReactNode;
  center?: ReactNode;
  cornerTopLeft?: ReactNode;
  cornerTopRight?: ReactNode;
  cornerBottomRight?: ReactNode;
  // Dragging is relative (locked in 2026-09-25; the old 'direct' mode, where
  // a touch set the BPM to that angle, is gone): a touchdown changes nothing
  // and the thumb turns by the finger's movement -- see relativeDrag.ts. A tap
  // does nothing. (A double-tap set the BPM to the nearest M.M. tick, with
  // two toasts, until 2026-10-28: it confused testers, and the keypad, -/+
  // and Tap already cover a far-off tempo.)
  debugOverlay?: boolean;
  onDebugInfoChange?: (info: DialDebugInfo) => void;
}

export function BPMDial({
  bpm,
  onChange,
  tapSession,
  onTap,
  tapButtonRef,
  topRow,
  center,
  cornerTopLeft,
  cornerTopRight,
  cornerBottomRight,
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

  const cutoutDegrees = 360 * DIAL_CUTOUT_FRACTION;
  const startAngle = 90 + cutoutDegrees / 2;
  const sweep = 360 - cutoutDegrees;
  const endAngle = startAngle + sweep;

  const anchors = useMemo(
    () => buildTickAnchors(startAngle, sweep, DIAL_TICK_SPACING),
    [startAngle, sweep],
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
        beyondRing,
        release,
        ...extra,
      });
    },
    [debugOverlay, onDebugInfoChange],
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
        startAngle,
        endAngle,
      );
      return clampBpm(angleToBpm(g.rel.thumbAngle, anchors, startAngle, endAngle));
    },
    [startAngle, endAngle, anchors],
  );

  const onPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      // A control under the finger owns the touch (see INTERACTIVE_SELECTOR).
      if (isInteractiveTarget(e.target)) return;
      const v = pointerVector(e);
      const beyondRing = v.radius > OUTER_START_RADIUS;

      // Only the first finger steers; a second finger or a palm can't take
      // the gesture over. A touchdown changes NOTHING (relative drag, see
      // relativeDrag.ts), so there's no no-start zone: a near-miss on
      // Play/Stop is harmless.
      if (!e.isPrimary) return;
      if (beyondRing) {
        reportDebug('down', v, bpm, true);
        return;
      }
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignored: setPointerCapture can throw NotFoundError when there's no
        // active pointer session at this exact instant (seen on real
        // touches, like the -/+ buttons, DialButtons.tsx); the gesture below
        // still starts either way.
      }
      const now = performance.now();
      gestureRef.current = {
        rel: startRelativeDrag(bpmToAngle(bpm, anchors)),
        downT: now,
        downX: v.x,
        downY: v.y,
      };
      historyRef.current = [{ t: now, bpm, x: v.x, y: v.y }];
      setDragging(true);
      reportDebug('down', v, bpm, false, undefined, {
        thumbAngle: gestureRef.current.rel.thumbAngle,
        travel: 0,
      });
    },
    [pointerVector, reportDebug, bpm, anchors],
  );

  const onPointerMove = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      const g = gestureRef.current;
      if (!g || !e.isPrimary) return;
      const v = pointerVector(e);
      const value = relativeValue(g, v);
      pushHistory({ t: performance.now(), bpm: value, x: v.x, y: v.y });
      onChange(value);
      reportDebug('move', v, value, v.radius > OUTER_START_RADIUS, undefined, {
        thumbAngle: g.rel.thumbAngle,
        travel: g.rel.travel,
      });
    },
    [
      pointerVector,
      relativeValue,
      pushHistory,
      onChange,
      reportDebug,
    ],
  );

  const onPointerUp = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      const g = gestureRef.current;
      if (!g || !e.isPrimary) return;
      const v = pointerVector(e);
      const now = performance.now();
      const finalValue = relativeValue(g, v);
      const { committedValue, release } = resolveRelease(v, finalValue, now);
      onChange(committedValue);
      // A short touch that barely moved is a tap: it never turned the thumb
      // (see DRAG_SLOP_PX). Only the BPM Gesture Overlay tells them apart.
      const isTap = qualifiesAsTap(now - g.downT, g.rel.travel);
      reportDebug('up', v, committedValue, v.radius > OUTER_START_RADIUS, release, {
        thumbAngle: g.rel.thumbAngle,
        travel: g.rel.travel,
        touch: isTap ? 'tap' : 'drag',
      });
      gestureRef.current = null;
      setDragging(false);
    },
    [
      pointerVector,
      relativeValue,
      resolveRelease,
      onChange,
      reportDebug,
    ],
  );

  const onPointerCancel = useCallback(
    (e: ReactPointerEvent<HTMLDivElement>) => {
      const v = pointerVector(e);
      reportDebug('cancel', v, bpm, v.radius > OUTER_START_RADIUS);
      gestureRef.current = null;
      setDragging(false);
    },
    [pointerVector, reportDebug, bpm],
  );

  // The arc's touched (dark) color while a finger is actually down -- real-
  // time drag feedback. A released tap no longer touches it.
  const progressClassName = [
    'bpm-dial__progress',
    dragging && 'bpm-dial__progress--active',
  ]
    .filter(Boolean)
    .join(' ');

  // Retriggers the flash CSS animation (.bpm-dial__progress--set-flash,
  // BPMDial.css) the moment a tap session first sets the BPM. Re-applying the
  // same class name doesn't replay a CSS animation on its own (retriggerClass).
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

            <circle
              cx={thumb.x}
              cy={thumb.y}
              r={thumbGeo.r}
              strokeWidth={thumbGeo.stroke}
              className="bpm-dial__thumb"
            />

            {/* Settings > Advanced > Debug Drag Overlay: shades where a touch can
                START a dial gesture -- a circle of OUTER_START_RADIUS around the
                center (the SVG is allowed to overflow while this is on, so a
                radius past its own square still shows). The pointer handlers
                live on the whole dial cluster, but a touch outside this circle,
                or on any button (Play/Stop, -/+, BPM number, Tap), doesn't start
                anything. pointer-events: none so it never affects the actual
                drag, only shows it. */}
            {debugOverlay && <circle cx={CENTER} cy={CENTER} r={OUTER_START_RADIUS} className="bpm-dial__debug-hit-area" />}

            {/* Inside this circle the finger's angle is too unstable to steer
                with, so the thumb ignores it (see RELATIVE_MIN_RADIUS in
                relativeDrag.ts). */}
            {debugOverlay && (
              <circle cx={CENTER} cy={CENTER} r={RELATIVE_MIN_RADIUS} className="bpm-dial__debug-min-radius" />
            )}

            {/* Boundary of OUTER_START_RADIUS -- a touchdown outside this circle
                never starts a drag (likely a mis-tap near the Tap/-/+ row
                rather than a grab at the ring), but unlike the no-start zone,
                an already-started drag is free to stray past it. */}
            {debugOverlay && (
              <circle cx={CENTER} cy={CENTER} r={OUTER_START_RADIUS} className="bpm-dial__debug-outer-bound" />
            )}
          </svg>

          {/* The center: Play/Stop. */}
          <div className="bpm-dial__center">
            {center}
          </div>

          {cornerTopLeft && <div className="bpm-dial__corner bpm-dial__corner--top-left">{cornerTopLeft}</div>}
          {cornerTopRight && <div className="bpm-dial__corner bpm-dial__corner--top-right">{cornerTopRight}</div>}
          {cornerBottomRight && (
            <div className="bpm-dial__corner bpm-dial__corner--bottom-right">{cornerBottomRight}</div>
          )}

          {/* Tap, anchored in the bottom-left corner: during a session it
              grows up and to the right from there (BPMDial.css), with the
              countdown toast above it. A real DOM element over the SVG, so it
              owns its touches (INTERACTIVE_SELECTOR). */}
          <div className="bpm-dial__corner bpm-dial__corner--bottom-left bpm-dial__tap-wrap">
            {tapSession.active && (
              <div className="bpm-dial__tap-toast bpm-dial__hint-toast bpm-dial__tap-count-toast" role="status">
                {tapSession.tapsToGo > 0 ? `${tapSession.tapsToGo} more to set BPM` : 'Taps now updating BPM'}
              </div>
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
                debugOverlay && 'debug-hit-target',
              ]
                .filter(Boolean)
                .join(' ')}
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
