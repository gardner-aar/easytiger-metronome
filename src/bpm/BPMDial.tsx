import { useCallback, useEffect, useRef, useState } from 'react';
import type { PointerEvent as ReactPointerEvent } from 'react';
import { GearIcon } from '../components/icons';
import { MAJOR_TICKS, MAX_BPM, MIN_BPM, MM_TICKS, clampBpm, nearestMM } from './constants';
import { useTapTempo } from './useTapTempo';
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

function bpmToAngle(bpm: number): number {
  return START_ANGLE + ((bpm - MIN_BPM) / (MAX_BPM - MIN_BPM)) * SWEEP;
}

// Normalizes a raw 0-360 pointer angle into the dial's [START, END] space,
// clamping anything that falls in the bottom gap to whichever end is nearer.
function angleToBpmClamped(rawAngleDeg: number): number {
  let a = rawAngleDeg;
  while (a < START_ANGLE - 1e-6) a += 360;
  if (a > END_ANGLE) {
    const distToEnd = a - END_ANGLE;
    const distToStartWrapped = START_ANGLE + 360 - a;
    a = distToEnd < distToStartWrapped ? END_ANGLE : START_ANGLE;
  }
  const t = (a - START_ANGLE) / SWEEP;
  return MIN_BPM + t * (MAX_BPM - MIN_BPM);
}

interface BPMDialProps {
  bpm: number;
  onChange: (bpm: number) => void;
  tapTempoAlpha: number;
  onOpenSettings: () => void;
}

interface DragState {
  lastAngle: number;
  moved: boolean;
}

export function BPMDial({ bpm, onChange, tapTempoAlpha, onOpenSettings }: BPMDialProps) {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const [dragging, setDragging] = useState(false);

  const pointerAngle = useCallback((e: ReactPointerEvent<SVGSVGElement>): number => {
    const rect = svgRef.current!.getBoundingClientRect();
    const scale = SIZE / rect.width;
    const x = (e.clientX - rect.left) * scale - CENTER;
    const y = (e.clientY - rect.top) * scale - CENTER;
    let deg = (Math.atan2(y, x) * 180) / Math.PI;
    if (deg < 0) deg += 360;
    return deg;
  }, []);

  const onPointerDown = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>) => {
      e.currentTarget.setPointerCapture(e.pointerId);
      dragRef.current = { lastAngle: pointerAngle(e), moved: false };
      setDragging(true);
    },
    [pointerAngle],
  );

  const onPointerMove = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>) => {
      if (!dragRef.current) return;
      const deg = pointerAngle(e);
      let diff = deg - dragRef.current.lastAngle;
      if (diff > 180) diff -= 360;
      if (diff < -180) diff += 360;
      if (Math.abs(diff) > 0.5) dragRef.current.moved = true;
      dragRef.current.lastAngle = deg;
      if (dragRef.current.moved) {
        const bpmDelta = (diff / SWEEP) * (MAX_BPM - MIN_BPM);
        onChange(clampBpm(bpm + bpmDelta));
      }
    },
    [pointerAngle, bpm, onChange],
  );

  const onPointerUp = useCallback(
    (e: ReactPointerEvent<SVGSVGElement>) => {
      if (!dragRef.current) return;
      if (!dragRef.current.moved) {
        // A tap (no drag movement) jumps to the nearest MM tick; dragging
        // the thumb is free to land on any integer BPM in range.
        onChange(nearestMM(angleToBpmClamped(pointerAngle(e))));
      }
      dragRef.current = null;
      setDragging(false);
    },
    [pointerAngle, onChange],
  );

  const step = useCallback((direction: 1 | -1) => onChange(clampBpm(bpm + direction)), [bpm, onChange]);

  // Fires on pointerdown (not click, which only resolves on pointerup) so
  // rapid repeated taps register immediately instead of each one waiting
  // for a full press-release cycle -- same pattern as BPMKeypadSheet.
  const onStepPointerDown = useCallback(
    (e: ReactPointerEvent<HTMLButtonElement>, direction: 1 | -1) => {
      e.preventDefault();
      step(direction);
    },
    [step],
  );

  const tap = useTapTempo(tapTempoAlpha, onChange);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      // Tapping along to a beat shouldn't require focusing anything; only
      // fire from the "nothing focused" state so other controls' own
      // space-to-activate behavior isn't hijacked.
      if (e.code === 'Space' && document.activeElement === document.body) {
        e.preventDefault();
        tap();
      }
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [tap]);

  const currentAngle = bpmToAngle(bpm);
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
          onPointerCancel={onPointerUp}
        >
          <path className="bpm-dial__track" d={arcPath(CENTER, CENTER, TRACK_RADIUS, START_ANGLE, END_ANGLE)} />
          <path
            className={dragging ? 'bpm-dial__progress bpm-dial__progress--active' : 'bpm-dial__progress'}
            d={arcPath(CENTER, CENTER, TRACK_RADIUS, START_ANGLE, currentAngle)}
          />

          {MM_TICKS.map((tick) => {
            const angle = bpmToAngle(tick);
            const isMajor = MAJOR_TICKS.has(tick);
            const innerRadius = TICK_OUTER_RADIUS - (isMajor ? 16 : 9);
            const p0 = polar(CENTER, CENTER, TICK_OUTER_RADIUS, angle);
            const p1 = polar(CENTER, CENTER, innerRadius, angle);
            return (
              <line
                key={tick}
                x1={p0.x}
                y1={p0.y}
                x2={p1.x}
                y2={p1.y}
                className={isMajor ? 'bpm-dial__tick bpm-dial__tick--major' : 'bpm-dial__tick'}
              />
            );
          })}

          {[...MAJOR_TICKS].map((tick) => {
            const angle = bpmToAngle(tick);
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
          className="bpm-dial__tap-btn"
          onPointerDown={(e) => {
            e.preventDefault();
            tap();
          }}
        >
          Tap
        </button>
      </div>

      <div className="bpm-dial__steppers">
        <button
          type="button"
          className="bpm-dial__step-btn"
          onPointerDown={(e) => onStepPointerDown(e, -1)}
          aria-label="Decrease tempo"
        >
          &minus;
        </button>
        <button
          type="button"
          className="bpm-dial__step-btn"
          onPointerDown={(e) => onStepPointerDown(e, 1)}
          aria-label="Increase tempo"
        >
          +
        </button>
        <button
          type="button"
          className="bpm-dial__settings-btn"
          onClick={onOpenSettings}
          aria-label="App settings"
        >
          <GearIcon className="bpm-dial__settings-icon" />
        </button>
      </div>
    </div>
  );
}
