import { useCallback, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { resumeAudioContext } from '../audio/audioEngine';
import { clampBpm } from './constants';
import { angleToBpm, bpmToAngle, buildTickAnchors, LABELED_MM_TICKS, SUBTICK_BPMS } from './dialGeometry';
import type { TapToastState } from './useTapTempo';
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

// The SVG's pointer handlers cover its whole square (see
// .bpm-dial__debug-hit-area below), which extends well past the ring into
// the corners and the BPM row above it -- a mis-tap that misses one of
// those buttons could otherwise still register as a dial touch. This
// only gates the *start* of a drag (see onPointerDown): a small, fixed
// tolerance past the ring's actual visual edge (TRACK_RADIUS + half its
// stroke width), not a tunable like noStartRadius, since it's just
// matching a known geometric boundary rather than an ergonomic judgment
// call. Deliberately does NOT gate an already-in-progress drag -- once
// started from within the ring, the angle stays perfectly stable out past
// this radius (unlike near the center), so freezing or rejecting it there
// would only make an otherwise-smooth drag feel broken.
const OUTER_HIT_RADIUS = TRACK_RADIUS + 12;

interface HistoryEntry {
  t: number;
  bpm: number;
  x: number;
  y: number;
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
  // True while the pointer sits within noStartRadius -- gates whether a
  // 'down' event starts a drag at all, but is purely informational for
  // move/up/cancel (an already-started drag keeps tracking through it).
  inNoStartZone: boolean;
  // True past OUTER_HIT_RADIUS -- informational for move/up/cancel (an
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

interface BPMDialProps {
  bpm: number;
  onChange: (bpm: number) => void;
  onTap: () => void;
  // Tap session status (see useTapTempo.ts) -- rendered as a small toast
  // above the center Tap button: "Keep tapping..." while a session is live,
  // then "Tap is set. Undo to X" for a few seconds once it ends.
  tapToast: TapToastState;
  onTapUndo: () => void;
  dialTickSpacing: number;
  // Settings > Advanced > "BPM Subticks (76-240)" -- adds a small,
  // unlabeled tick mark every other BPM across that range (see
  // dialGeometry.ts's SUBTICK_BPMS).
  bpmSubticksEnabled: boolean;
  dialCutoutPercent: number;
  // Neither a tap nor a drag can start within this radius of center (a
  // likely near-miss on the Tap button) -- see onPointerDown. A drag
  // already under way is free to move through it regardless -- see
  // onPointerMove.
  noStartRadius: number;
  debugOverlay?: boolean;
  onDebugInfoChange?: (info: DialDebugInfo) => void;
}

export function BPMDial({
  bpm,
  onChange,
  onTap,
  tapToast,
  onTapUndo,
  dialTickSpacing,
  bpmSubticksEnabled,
  dialCutoutPercent,
  noStartRadius,
  debugOverlay = false,
  onDebugInfoChange,
}: BPMDialProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const historyRef = useRef<HistoryEntry[]>([]);

  const cutoutDegrees = 360 * dialCutoutPercent;
  const startAngle = 90 + cutoutDegrees / 2;
  const sweep = 360 - cutoutDegrees;
  const endAngle = startAngle + sweep;

  const anchors = useMemo(
    () => buildTickAnchors(startAngle, sweep, dialTickSpacing),
    [startAngle, sweep, dialTickSpacing],
  );
  const labeledTicks = LABELED_MM_TICKS;
  const subtickAnchors = useMemo(
    () => (bpmSubticksEnabled ? SUBTICK_BPMS.map((bpm) => ({ bpm, angle: bpmToAngle(bpm, anchors) })) : []),
    [bpmSubticksEnabled, anchors],
  );

  const pointerVector = useCallback((e: ReactPointerEvent<SVGSVGElement>): PointerVector => {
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
      });
    },
    [debugOverlay, onDebugInfoChange, noStartRadius],
  );

  const onPointerDown = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>) => {
      const v = pointerVector(e);
      const beyondRing = v.radius > OUTER_HIT_RADIUS;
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
      // intentional grab at the ring. See OUTER_HIT_RADIUS's own comment.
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
    [pointerVector, liveValueFromVector, onChange, reportDebug, noStartRadius, bpm],
  );

  const onPointerMove = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>) => {
      if (!dragging) return;
      const v = pointerVector(e);
      const beyondRing = v.radius > OUTER_HIT_RADIUS;
      // Once a drag has started, it's free to move anywhere -- including
      // back through the center's no-start zone, or past the outer ring --
      // since those radii only gate *starting* a gesture (see
      // onPointerDown), never one already in progress.
      const value = liveValueFromVector(v);
      const now = performance.now();
      const history = historyRef.current;
      history.push({ t: now, bpm: value, x: v.x, y: v.y });
      while (history.length > 1 && now - history[0].t > HISTORY_MAX_AGE_MS) {
        history.shift();
      }
      onChange(value);
      reportDebug('move', v, value, beyondRing);
    },
    [dragging, pointerVector, liveValueFromVector, onChange, reportDebug],
  );

  const onPointerUp = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>) => {
      if (!dragging) return;
      const v = pointerVector(e);
      const beyondRing = v.radius > OUTER_HIT_RADIUS;
      const finalValue = liveValueFromVector(v);

      const now = performance.now();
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
      onChange(committedValue);
      reportDebug('up', v, committedValue, beyondRing, {
        finalBpm: finalValue,
        settledBpm: settled?.bpm ?? null,
        diffPx,
        committedBpm: committedValue,
        source: usedSettled ? 'settled' : 'final',
        settledSource,
      });
      setDragging(false);
    },
    [dragging, pointerVector, liveValueFromVector, onChange, reportDebug],
  );

  const onPointerCancel = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>) => {
      const v = pointerVector(e);
      reportDebug('cancel', v, bpm, v.radius > OUTER_HIT_RADIUS);
      setDragging(false);
    },
    [pointerVector, reportDebug, bpm],
  );

  const currentAngle = bpmToAngle(bpm, anchors);
  const thumb = polar(CENTER, CENTER, TRACK_RADIUS, currentAngle);

  return (
    <div className="bpm-dial">
      <div className="bpm-dial__ring">
        <svg
          ref={svgRef}
          viewBox={`0 0 ${SIZE} ${SIZE}`}
          className="bpm-dial__svg"
          onPointerDown={onPointerDown}
          onPointerMove={onPointerMove}
          onPointerUp={onPointerUp}
          onPointerCancel={onPointerCancel}
        >
          <path className="bpm-dial__track" d={arcPath(CENTER, CENTER, TRACK_RADIUS, startAngle, endAngle)} />
          <path
            className={dragging ? 'bpm-dial__progress bpm-dial__progress--active' : 'bpm-dial__progress'}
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

          <circle cx={thumb.x} cy={thumb.y} r={dragging ? 12 : 10} className="bpm-dial__thumb" />

          {/* Settings > Advanced > Debug Drag Overlay: shades the SVG's full
              square hit-test area (not just the visible ring) -- every
              pointer event handler below is attached to this whole square.
              A touchdown outside the two boundary circles drawn below (the
              center no-start zone, and the ring's own outer edge) won't
              start a drag; anywhere inside them still can. pointer-events:
              none so it never affects the actual drag, only shows it. */}
          {debugOverlay && <rect x={0} y={0} width={SIZE} height={SIZE} className="bpm-dial__debug-hit-area" />}

          {/* Boundary of noStartRadius (Settings > Advanced > No-Start
              Radius) -- a touchdown inside this circle never starts a tap
              or a drag; a drag already in progress is completely
              unaffected passing through it. Drawn on top of the hit-area
              shading so the boundary itself is visible for tuning. */}
          {debugOverlay && (
            <circle cx={CENTER} cy={CENTER} r={noStartRadius} className="bpm-dial__debug-no-start" />
          )}

          {/* Boundary of OUTER_HIT_RADIUS -- a touchdown outside this circle
              never starts a drag (likely a mis-tap near the Tap/-/+ row
              rather than a grab at the ring), but unlike the no-start zone,
              an already-started drag is free to stray past it. */}
          {debugOverlay && (
            <circle cx={CENTER} cy={CENTER} r={OUTER_HIT_RADIUS} className="bpm-dial__debug-outer-bound" />
          )}
        </svg>

        {/* Centered above the Tap button, roughly midway between it and the
            ring's labeled tick numbers (which all sit at a fixed radius --
            see the "- 32" in the labeled-tick <text> block above -- so this
            fixed position stays clear of them regardless of dialTickSpacing,
            even when a label lands right at the top). Moved here from
            BpmStepperRow, which used to carry it next to the BPM number
            itself. */}
        <div className="bpm-dial__bpm-label" aria-hidden="true">
          BPM
        </div>

        {/* Sits on top of the ring's own drag/tap handling as a real DOM
            element layered above the svg, so it never triggers the ring's
            own pointer handlers the way the old in-svg hit-circle needed
            stopPropagation to avoid. Play/Stop used to live here; it moved
            up into BpmStepperRow, leaving this center spot for Tap. */}
        <div className="bpm-dial__tap-wrap">
          {tapToast.status === 'active' && (
            <div className="bpm-dial__tap-toast" role="status">
              Keep tapping…
            </div>
          )}
          {tapToast.status === 'done' && (
            <div className="bpm-dial__tap-toast bpm-dial__tap-toast--done" role="status">
              <span>Tap is set.</span>
              <button type="button" className="bpm-dial__tap-toast-undo" onClick={onTapUndo}>
                Undo to {tapToast.previousBpm}
              </button>
            </div>
          )}
          <button
            type="button"
            className="bpm-dial__tap-btn"
            onPointerDown={(e) => {
              e.preventDefault();
              onTap();
            }}
            onClick={() => {
              // Same fix as the Play button (BpmStepperRow.tsx), same
              // reasoning: this button's real work happens on onPointerDown
              // above for minimum tap-timing latency, but a real bug report
              // (2026-09, force-quit + relaunch, tap tempo as the very
              // first interaction of a fresh session) confirmed the same
              // iOS Safari gate applies here too -- no resumeAudioContext()
              // call existed on this path at all before this fix, so the
              // click sound could stay silent (tap timing itself is
              // unaffected either way, see handleTap's own comment) for the
              // entire session until something else happened to unlock
              // audio. This click-tied call (same physical tap,
              // microseconds after the pointerdown above) is deliberately
              // independent of onTap() -- it only attempts to resume audio,
              // never re-registers the tap itself.
              void resumeAudioContext();
            }}
          >
            Tap
          </button>
        </div>
      </div>
    </div>
  );
}
