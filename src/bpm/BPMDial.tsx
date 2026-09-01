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

  const pointerAngle = useCallback((e: ReactPointerEvent<SVGSVGElement>): number => {
    const rect = svgRef.current!.getBoundingClientRect();
    const scale = SIZE / rect.width;
    const x = (e.clientX - rect.left) * scale - CENTER;
    const y = (e.clientY - rect.top) * scale - CENTER;
    let deg = (Math.atan2(y, x) * 180) / Math.PI;
    if (deg < 0) deg += 360;
    return deg;
  }, []);

  // Direct-angle mapping: every pointer event recomputes the value from
  // where the finger is right now, rather than accumulating a delta from the
  // last event -- so the thumb always sits exactly under the touch point.
  const liveValueFromEvent = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>): number => {
      const angle = pointerAngle(e);
      return clampBpm(angleToBpm(angle, anchors, startAngle, endAngle));
    },
    [pointerAngle, anchors, startAngle, endAngle],
  );

  const onPointerDown = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      setDragging(true);
      const value = liveValueFromEvent(e);
      historyRef.current = [{ t: performance.now(), bpm: value }];
      onChange(value);
    },
    [liveValueFromEvent, onChange],
  );

  const onPointerMove = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>) => {
      if (!dragging) return;
      const value = liveValueFromEvent(e);
      const now = performance.now();
      const history = historyRef.current;
      history.push({ t: now, bpm: value });
      while (history.length > 1 && now - history[0].t > HISTORY_MAX_AGE_MS) {
        history.shift();
      }
      onChange(value);
    },
    [dragging, liveValueFromEvent, onChange],
  );

  const onPointerUp = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>) => {
      if (!dragging) return;
      const finalValue = liveValueFromEvent(e);
      const now = performance.now();
      const history = historyRef.current;
      let settledValue: number | null = null;
      for (let i = history.length - 1; i >= 0; i--) {
        if (now - history[i].t >= RELEASE_LOOKBACK_MS) {
          settledValue = history[i].bpm;
          break;
        }
      }
      const committedValue =
        settledValue !== null && Math.abs(finalValue - settledValue) <= RELEASE_DEADZONE_BPM
          ? settledValue
          : finalValue;
      onChange(committedValue);
      setDragging(false);
    },
    [dragging, liveValueFromEvent, onChange],
  );

  const onPointerCancel = useCallback(() => {
    setDragging(false);
  }, []);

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
