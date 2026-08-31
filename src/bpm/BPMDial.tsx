import { useCallback, useMemo, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { PlayIcon, StopIcon } from '../components/icons';
import { clampBpm } from './constants';
import {
  angleToBpm,
  bpmToAngle,
  buildTickAnchors,
  chooseLabeledTicks,
  gradientMixPercentForBpm,
  nearestTickByAngle,
} from './dialGeometry';
import './BPMDial.css';

// Dial geometry: a near-full circle with a gap at the bottom for the
// stepper/tap controls, so a user never has to drag all the way around.
// 0deg = 3 o'clock, 90deg = 6 o'clock, increasing clockwise.
const START_ANGLE = 125;
const SWEEP = 290;
const END_ANGLE = START_ANGLE + SWEEP;

const SIZE = 320;
const CENTER = SIZE / 2;
const TRACK_RADIUS = 128;
const TICK_OUTER_RADIUS = 122;

// Number of arc slices drawn to approximate the monochromatic gradient track.
const GRADIENT_SEGMENTS = 120;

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
  snapToMM: boolean;
  onSnapToMMChange: (snap: boolean) => void;
}

export function BPMDial({
  bpm,
  onChange,
  isPlaying,
  onPlayStop,
  onTap,
  dialTickSpacing,
  mmLabelSpacing,
  snapToMM,
  onSnapToMMChange,
}: BPMDialProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [dragging, setDragging] = useState(false);

  const anchors = useMemo(
    () => buildTickAnchors(START_ANGLE, SWEEP, dialTickSpacing),
    [dialTickSpacing],
  );
  const labeledTicks = useMemo(() => chooseLabeledTicks(mmLabelSpacing), [mmLabelSpacing]);

  // Gradient segments are colored by the BPM the *current tick spacing*
  // maps to that angle, so wherever the spacing slider compresses BPM range
  // into less angle, the color changes faster there, and vice versa.
  const gradientSegments = useMemo(() => {
    const segs: { a0: number; a1: number; mixPct: number }[] = [];
    const step = SWEEP / GRADIENT_SEGMENTS;
    for (let i = 0; i < GRADIENT_SEGMENTS; i++) {
      const a0 = START_ANGLE + i * step;
      const a1 = START_ANGLE + (i + 1) * step;
      const bpmAtMid = angleToBpm((a0 + a1) / 2, anchors, START_ANGLE, END_ANGLE);
      segs.push({ a0, a1, mixPct: gradientMixPercentForBpm(bpmAtMid) });
    }
    return segs;
  }, [anchors]);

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
      if (snapToMM) return nearestTickByAngle(angle, anchors, START_ANGLE);
      return clampBpm(angleToBpm(angle, anchors, START_ANGLE, END_ANGLE));
    },
    [pointerAngle, anchors, snapToMM],
  );

  const onPointerDown = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      setDragging(true);
      onChange(liveValueFromEvent(e));
    },
    [liveValueFromEvent, onChange],
  );

  const onPointerMove = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>) => {
      if (!dragging) return;
      onChange(liveValueFromEvent(e));
    },
    [dragging, liveValueFromEvent, onChange],
  );

  const onPointerUp = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>) => {
      if (!dragging) return;
      onChange(liveValueFromEvent(e));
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
          {gradientSegments.map((seg, i) => (
            <path
              key={i}
              className="bpm-dial__track-segment"
              d={arcPath(CENTER, CENTER, TRACK_RADIUS, seg.a0, seg.a1)}
              stroke={`color-mix(in srgb, var(--accent) ${seg.mixPct}%, var(--bg) ${100 - seg.mixPct}%)`}
            />
          ))}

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

        {/* Sits in the ring's bottom cutout, where Tap used to be -- a
            toggle push button (not the Settings sliding-pill switch style),
            since this needs to be reachable without leaving the dial. */}
        <button
          type="button"
          className={snapToMM ? 'bpm-dial__snap-btn bpm-dial__snap-btn--on' : 'bpm-dial__snap-btn'}
          onClick={() => onSnapToMMChange(!snapToMM)}
          aria-pressed={snapToMM}
          aria-label="Toggle dial snap to MM"
        >
          <span>Snap</span>
          <span>MM</span>
        </button>
      </div>
    </div>
  );
}
