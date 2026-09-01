import { useCallback, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { PlayIcon, StopIcon } from '../components/icons';
import { clampBpm } from './constants';
import { angleToBpm, bpmToAngle, buildTickAnchors, chooseLabeledTicks } from './dialGeometry';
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
// literal final position is trusted as intentional. HISTORY_MAX_AGE_MS just
// bounds how much move history is kept around during a long drag.
const RELEASE_LOOKBACK_MS = 100;
const RELEASE_DEADZONE_BPM = 2;
const HISTORY_MAX_AGE_MS = 500;

interface HistoryEntry {
  t: number;
  bpm: number;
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
  release?: {
    finalBpm: number;
    settledBpm: number | null;
    diff: number | null;
    committedBpm: number;
    usedSettled: boolean;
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
  const liveValueFromVector = useCallback(
    (v: PointerVector): number => clampBpm(angleToBpm(v.angleDeg, anchors, startAngle, endAngle)),
    [anchors, startAngle, endAngle],
  );

  const reportDebug = useCallback(
    (event: DialDebugInfo['event'], v: PointerVector, value: number, release?: DialDebugInfo['release']) => {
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
        release,
      });
    },
    [debugOverlay, onDebugInfoChange],
  );

  const onPointerDown = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      setDragging(true);
      const v = pointerVector(e);
      const value = liveValueFromVector(v);
      historyRef.current = [{ t: performance.now(), bpm: value }];
      onChange(value);
      reportDebug('down', v, value);
    },
    [pointerVector, liveValueFromVector, onChange, reportDebug],
  );

  const onPointerMove = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>) => {
      if (!dragging) return;
      const v = pointerVector(e);
      const value = liveValueFromVector(v);
      const now = performance.now();
      const history = historyRef.current;
      history.push({ t: now, bpm: value });
      while (history.length > 1 && now - history[0].t > HISTORY_MAX_AGE_MS) {
        history.shift();
      }
      onChange(value);
      reportDebug('move', v, value);
    },
    [dragging, pointerVector, liveValueFromVector, onChange, reportDebug],
  );

  const onPointerUp = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>) => {
      if (!dragging) return;
      const v = pointerVector(e);
      const finalValue = liveValueFromVector(v);
      const now = performance.now();
      const history = historyRef.current;
      let settledValue: number | null = null;
      for (let i = history.length - 1; i >= 0; i--) {
        if (now - history[i].t >= RELEASE_LOOKBACK_MS) {
          settledValue = history[i].bpm;
          break;
        }
      }
      const diff = settledValue !== null ? Math.abs(finalValue - settledValue) : null;
      const usedSettled = settledValue !== null && diff !== null && diff <= RELEASE_DEADZONE_BPM;
      const committedValue = usedSettled ? (settledValue as number) : finalValue;
      onChange(committedValue);
      reportDebug('up', v, committedValue, { finalBpm: finalValue, settledBpm: settledValue, diff, committedBpm: committedValue, usedSettled });
      setDragging(false);
    },
    [dragging, pointerVector, liveValueFromVector, onChange, reportDebug],
  );

  const onPointerCancel = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>) => {
      const v = pointerVector(e);
      reportDebug('cancel', v, liveValueFromVector(v));
      setDragging(false);
    },
    [pointerVector, liveValueFromVector, reportDebug],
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
              pointer event handler below is attached to this whole square,
              so a touch anywhere in it, including deep in the middle,
              currently counts as dial input. pointer-events: none so it
              never affects the actual drag, only shows it. */}
          {debugOverlay && <rect x={0} y={0} width={SIZE} height={SIZE} className="bpm-dial__debug-hit-area" />}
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
        {/* Outside the ring's own circular footprint (the dial's bounding
            box has empty corners the circle never reaches -- see
            .bpm-dial__bottom-row's comment), at the bottom-left corner for
            an easy one-handed reach that doesn't compete with the dial
            drag gesture. */}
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
      </div>
    </div>
  );
}
