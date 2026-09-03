import { useCallback, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { PlayIcon, StopIcon } from '../components/icons';
import { clampBpm } from './constants';
import { angleToBpm, bpmToAngle, buildTickAnchors, chooseLabeledTicks, nearestTickByAngle } from './dialGeometry';
import { useHoldToSkipMM } from './useHoldToSkipMM';
import './BPMDial.css';

// Dial geometry: a near-full circle with a gap at the bottom for the
// stepper/tap controls, so a user never has to drag all the way around.
// 0deg = 3 o'clock, 90deg = 6 o'clock, increasing clockwise. The gap's size
// (dialCutoutPercent, a fraction of the full circle) is configurable via
// Settings > Advanced; it's centered on 90deg (6 o'clock) either way, so
// growing or shrinking it never shifts where the gap sits, just how wide it
// is.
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

// Settings > Dial tap-to-set snaps to MM only affects a genuine tap -- a
// touchdown that releases with barely any movement from where it started,
// distinct from a drag (which always lands on a free integer BPM,
// regardless of this setting). Reuses RELEASE_DEADZONE_PX's magnitude:
// both represent the same "how far is still just incidental touch wobble,
// not intentional movement" judgment call, just applied to the whole
// gesture (down to up) instead of only its last moment.
const TAP_MAX_DISTANCE_PX = RELEASE_DEADZONE_PX;

// A stationary tap (see TAP_MAX_DISTANCE_PX) that lands this close to
// center is treated as a near-miss on the Play/Stop button rather than an
// intentional tap-to-set, and is reverted entirely -- but unlike
// deadZoneRadius, this does NOT stop a drag from starting in the same
// spot. On-device testing found blocking drags near the button felt worse
// than unrestricted dragging (see deadZoneRadius's own comment in
// appState.ts), which is exactly what made that setting default to 0 --
// but a drag and a mis-tap are easy to tell apart after the fact (did the
// finger move?), so there's no need to trade one off against the other.
// A tap this close to the pivot was never a reliable way to dial in a
// specific tempo anyway, given how sensitive the angle-to-BPM mapping is
// that close to center -- so nothing legitimate is lost by rejecting it.
//
// The SVG's pointer handlers cover its whole square (see
// .bpm-dial__debug-hit-area below), which extends well past the ring into
// the corners and the Tap/-/+ row beneath it -- a mis-tap that misses one
// of those buttons could otherwise still register as a dial touch. This
// only gates the *start* of a drag (see onPointerDown): a small, fixed
// tolerance past the ring's actual visual edge (TRACK_RADIUS + half its
// stroke width), not a tunable like deadZoneRadius, since it's just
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
  inDeadZone: boolean;
  // True while the pointer sits within tapRejectRadius -- informational
  // only (never gates the 'down' event, unlike inDeadZone); what actually
  // matters is whether the *release* was a tap that landed in there too
  // (see release.source === 'tap-rejected').
  inTapRejectZone: boolean;
  // True past OUTER_HIT_RADIUS -- informational for move/up/cancel (an
  // already-started drag keeps tracking out there), but gates whether a
  // 'down' event actually started a drag at all.
  beyondRing: boolean;
  release?: {
    finalBpm: number;
    settledBpm: number | null;
    diffPx: number | null;
    committedBpm: number;
    source: 'final' | 'settled' | 'dead-zone' | 'tap-to-set' | 'tap-rejected';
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
  isPlaying: boolean;
  onPlayStop: () => void;
  onTap: () => void;
  dialTickSpacing: number;
  mmLabelSpacing: number;
  dialCutoutPercent: number;
  deadZoneRadius: number;
  // How close to center a stationary tap gets rejected/reverted as a
  // likely near-miss on the Play/Stop button -- see the block comment
  // above OUTER_HIT_RADIUS. Never affects where a drag can start.
  tapRejectRadius: number;
  // Only affects a tap (see TAP_MAX_DISTANCE_PX) -- dragging always lands
  // on a free integer BPM regardless of this setting.
  tapSnapsToMM: boolean;
  debugOverlay?: boolean;
  onDebugInfoChange?: (info: DialDebugInfo) => void;
}

export function BPMDial({
  bpm,
  onChange,
  isPlaying,
  onPlayStop,
  onTap,
  dialTickSpacing,
  mmLabelSpacing,
  dialCutoutPercent,
  deadZoneRadius,
  tapRejectRadius,
  tapSnapsToMM,
  debugOverlay = false,
  onDebugInfoChange,
}: BPMDialProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [dragging, setDragging] = useState(false);
  const historyRef = useRef<HistoryEntry[]>([]);
  // The last value computed outside the dead zone -- what a drag freezes at
  // while passing through the center, and what a release commits to if the
  // finger lifts off while still inside it.
  const lastValidRef = useRef<{ bpm: number; x: number; y: number } | null>(null);
  // What bpm was before this gesture started -- what a rejected near-button
  // tap (see tapRejectRadius) reverts to, undoing the live onChange that
  // already fired on pointerdown.
  const preGestureBpmRef = useRef(bpm);

  const cutoutDegrees = 360 * dialCutoutPercent;
  const startAngle = 90 + cutoutDegrees / 2;
  const sweep = 360 - cutoutDegrees;
  const endAngle = startAngle + sweep;

  const anchors = useMemo(
    () => buildTickAnchors(startAngle, sweep, dialTickSpacing),
    [startAngle, sweep, dialTickSpacing],
  );
  const labeledTicks = useMemo(() => chooseLabeledTicks(mmLabelSpacing), [mmLabelSpacing]);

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
  // Always free/unsnapped -- Settings > Dial tap-to-set snaps to MM only
  // applies at release, and only for a tap (see onPointerUp).
  const liveValueFromVector = useCallback(
    (v: PointerVector): number => clampBpm(angleToBpm(v.angleDeg, anchors, startAngle, endAngle)),
    [anchors, startAngle, endAngle],
  );

  const reportDebug = useCallback(
    (
      event: DialDebugInfo['event'],
      v: PointerVector,
      value: number,
      inDeadZone: boolean,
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
        inDeadZone,
        inTapRejectZone: v.radius <= tapRejectRadius,
        beyondRing,
        release,
      });
    },
    [debugOverlay, onDebugInfoChange, tapRejectRadius],
  );

  const onPointerDown = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>) => {
      const v = pointerVector(e);
      const beyondRing = v.radius > OUTER_HIT_RADIUS;
      // Too close to center -- likely a near-miss on the Play/Stop button
      // (which sits there already) rather than an intentional dial touch.
      // Don't start a drag at all; the user can lift and retry closer to
      // the ring.
      if (v.radius < deadZoneRadius) {
        reportDebug('down', v, bpm, true, beyondRing);
        return;
      }
      // Past the ring's actual visual edge -- likely a mis-tap near the
      // Tap/-/+ row (or the empty corners) that missed its target, not an
      // intentional grab at the ring. See OUTER_HIT_RADIUS's own comment.
      if (beyondRing) {
        reportDebug('down', v, bpm, false, true);
        return;
      }
      try {
        // Keeps the drag tracked even if the finger slides off the SVG
        // before releasing. Guarded: setPointerCapture can throw
        // NotFoundError if there's no active pointer session at this
        // exact instant -- confirmed reproducible even for an otherwise
        // valid on-ring touchdown (see PlayButtonRow's stepper buttons,
        // which hit the same thing) -- letting that abort the rest of
        // this handler would make an entirely legitimate touch on the
        // ring silently do nothing.
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignored -- the drag below still starts either way.
      }
      setDragging(true);
      preGestureBpmRef.current = bpm;
      const value = liveValueFromVector(v);
      historyRef.current = [{ t: performance.now(), bpm: value, x: v.x, y: v.y }];
      lastValidRef.current = { bpm: value, x: v.x, y: v.y };
      onChange(value);
      reportDebug('down', v, value, false, false);
    },
    [pointerVector, liveValueFromVector, onChange, reportDebug, deadZoneRadius, bpm],
  );

  const onPointerMove = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>) => {
      if (!dragging) return;
      const v = pointerVector(e);
      const beyondRing = v.radius > OUTER_HIT_RADIUS;
      // A drag already in progress is free to pass through the center --
      // just stop updating while inside it, and resume the moment it comes
      // back out, rather than ending the gesture or jumping to whatever
      // the center's (highly angle-sensitive) position implies.
      if (v.radius < deadZoneRadius) {
        reportDebug('move', v, lastValidRef.current?.bpm ?? bpm, true, beyondRing);
        return;
      }
      // Unlike the inner dead zone, straying past the outer edge mid-drag
      // is left alone entirely -- see OUTER_HIT_RADIUS's comment for why.
      const value = liveValueFromVector(v);
      const now = performance.now();
      const history = historyRef.current;
      history.push({ t: now, bpm: value, x: v.x, y: v.y });
      while (history.length > 1 && now - history[0].t > HISTORY_MAX_AGE_MS) {
        history.shift();
      }
      lastValidRef.current = { bpm: value, x: v.x, y: v.y };
      onChange(value);
      reportDebug('move', v, value, false, beyondRing);
    },
    [dragging, pointerVector, liveValueFromVector, onChange, reportDebug, deadZoneRadius, bpm],
  );

  const onPointerUp = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>) => {
      if (!dragging) return;
      const v = pointerVector(e);
      const beyondRing = v.radius > OUTER_HIT_RADIUS;

      if (v.radius < deadZoneRadius) {
        // Lifted off while still inside the dead zone -- that position
        // isn't trustworthy, so keep whatever was last valid instead.
        const committedValue = lastValidRef.current?.bpm ?? bpm;
        onChange(committedValue);
        reportDebug('up', v, committedValue, true, beyondRing, {
          finalBpm: committedValue,
          settledBpm: null,
          diffPx: null,
          committedBpm: committedValue,
          source: 'dead-zone',
          settledSource: 'none',
        });
        setDragging(false);
        return;
      }

      const finalValue = liveValueFromVector(v);

      // A tap -- released with barely any net movement from where the
      // finger first went down -- snaps to the nearest MM tick when
      // Settings > Dial tap-to-set snaps to MM is on. A genuine drag (net
      // movement past TAP_MAX_DISTANCE_PX) always lands free, regardless
      // of this setting.
      const downSample = historyRef.current[0] ?? null;
      const tapDistancePx = downSample ? Math.hypot(v.x - downSample.x, v.y - downSample.y) : null;
      const wasTap = tapDistancePx !== null && tapDistancePx <= TAP_MAX_DISTANCE_PX;

      // A tap that touched down this close to center is almost certainly a
      // near-miss on the Play/Stop button, not an intentional tap-to-set --
      // revert to whatever bpm was before this gesture, regardless of
      // tapSnapsToMM. See tapRejectRadius's own comment.
      const downRadius = downSample ? Math.hypot(downSample.x, downSample.y) : null;
      if (wasTap && downRadius !== null && downRadius <= tapRejectRadius) {
        const revertedValue = preGestureBpmRef.current;
        onChange(revertedValue);
        reportDebug('up', v, revertedValue, false, beyondRing, {
          finalBpm: finalValue,
          settledBpm: null,
          diffPx: tapDistancePx,
          committedBpm: revertedValue,
          source: 'tap-rejected',
          settledSource: 'none',
        });
        setDragging(false);
        return;
      }

      if (wasTap && tapSnapsToMM) {
        const committedValue = nearestTickByAngle(v.angleDeg, anchors, startAngle);
        onChange(committedValue);
        reportDebug('up', v, committedValue, false, beyondRing, {
          finalBpm: finalValue,
          settledBpm: null,
          diffPx: tapDistancePx,
          committedBpm: committedValue,
          source: 'tap-to-set',
          settledSource: 'none',
        });
        setDragging(false);
        return;
      }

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
      reportDebug('up', v, committedValue, false, beyondRing, {
        finalBpm: finalValue,
        settledBpm: settled?.bpm ?? null,
        diffPx,
        committedBpm: committedValue,
        source: usedSettled ? 'settled' : 'final',
        settledSource,
      });
      setDragging(false);
    },
    [
      dragging,
      pointerVector,
      liveValueFromVector,
      onChange,
      reportDebug,
      deadZoneRadius,
      tapRejectRadius,
      bpm,
      tapSnapsToMM,
      anchors,
      startAngle,
    ],
  );

  const onPointerCancel = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>) => {
      const v = pointerVector(e);
      reportDebug('cancel', v, lastValidRef.current?.bpm ?? bpm, v.radius < deadZoneRadius, v.radius > OUTER_HIT_RADIUS);
      setDragging(false);
    },
    [pointerVector, reportDebug, deadZoneRadius, bpm],
  );

  const { startHold, clearHold } = useHoldToSkipMM(bpm, onChange);

  // Fires on pointerdown (not click, which only resolves on pointerup) so
  // rapid repeated taps register immediately instead of each one waiting
  // for a full press-release cycle -- same pattern as BPMKeypadSheet. A
  // hold past useHoldToSkipMM's delay layers a repeating MM-tick skip on
  // top, without changing this instant first step at all.
  const onStepPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLButtonElement>, direction: 1 | -1) => {
      e.preventDefault();
      try {
        // Keeps the hold tracked even if the finger drifts off the button
        // before releasing. Guarded: setPointerCapture can throw if
        // there's no active pointer session at this exact instant (e.g. a
        // very fast repeated tap) -- rare, but letting that abort the
        // rest of this handler would silently break the button's basic
        // step entirely, not just the long-press.
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Ignored -- the step below still applies either way.
      }
      onChange(clampBpm(bpm + direction));
      startHold(direction);
    },
    [bpm, onChange, startHold],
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
              center dead zone, and the ring's own outer edge) won't start a
              drag; anywhere inside them still can. pointer-events: none so
              it never affects the actual drag, only shows it. */}
          {debugOverlay && <rect x={0} y={0} width={SIZE} height={SIZE} className="bpm-dial__debug-hit-area" />}

          {/* Boundary of the center dead zone (Settings > Advanced > Center
              Dead Zone) -- a touchdown inside this circle never starts a
              drag; a drag already in progress freezes while passing
              through it. Drawn on top of the hit-area shading so the
              boundary itself is visible for tuning the radius. */}
          {debugOverlay && (
            <circle cx={CENTER} cy={CENTER} r={deadZoneRadius} className="bpm-dial__debug-dead-zone" />
          )}

          {/* Boundary of tapRejectRadius (Settings > Advanced > Tap Reject
              Radius) -- a drag can still start and be tracked anywhere
              inside this circle (unlike the dead zone above); only a
              stationary tap that both starts and ends in here gets
              reverted at release, as a likely near-miss on the Play/Stop
              button rather than an intentional tap-to-set. */}
          {debugOverlay && (
            <circle cx={CENTER} cy={CENTER} r={tapRejectRadius} className="bpm-dial__debug-tap-reject" />
          )}

          {/* Boundary of OUTER_HIT_RADIUS -- a touchdown outside this circle
              never starts a drag (likely a mis-tap near the Tap/-/+ row
              rather than a grab at the ring), but unlike the center dead
              zone, an already-started drag is free to stray past it. */}
          {debugOverlay && (
            <circle cx={CENTER} cy={CENTER} r={OUTER_HIT_RADIUS} className="bpm-dial__debug-outer-bound" />
          )}
        </svg>

        {/* Sits on top of the ring's own drag/tap handling as a real DOM
            element layered above the svg, so it never triggers the ring's
            own pointer handlers the way the old in-svg hit-circle needed
            stopPropagation to avoid. */}
        <button
          type="button"
          className="bpm-dial__play-btn"
          onClick={onPlayStop}
          aria-label={isPlaying ? 'Stop' : 'Play'}
          aria-pressed={isPlaying}
        >
          {isPlaying ? <StopIcon /> : <PlayIcon />}
        </button>
      </div>

      <div className="bpm-dial__bottom-row">
        <button
          type="button"
          className="bpm-dial__step-btn"
          onPointerDown={(e) => onStepPointerDown(e, -1)}
          onPointerUp={clearHold}
          onPointerCancel={clearHold}
          aria-label="Decrease tempo"
        >
          &minus;
        </button>

        <button
          type="button"
          className="bpm-dial__tap-btn"
          onPointerDown={(e) => {
            e.preventDefault();
            onTap();
          }}
        >
          Tap
        </button>

        <button
          type="button"
          className="bpm-dial__step-btn"
          onPointerDown={(e) => onStepPointerDown(e, 1)}
          onPointerUp={clearHold}
          onPointerCancel={clearHold}
          aria-label="Increase tempo"
        >
          +
        </button>
      </div>
    </div>
  );
}
