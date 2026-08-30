import { useEffect, useRef } from 'react';
import { getAudioContext } from '../audio/audioEngine';
import type { MetronomeScheduler, ScheduledBeat } from '../audio/scheduler';
import './PendulumAnimation.css';

// Real metronomes click at BOTH swing extremes (docs/Features.md: "Click
// sound sync to far left and right motion"), so one beat = one half-swing,
// alternating side by beat parity.
const AMPLITUDE_DEG = 28;
const PIVOT = { x: 100, y: 184 };
const BOB_Y = 20;
const BOB_RADIUS = 13;
const REST_ANGLE = 0;

function easeInOutSine(p: number): number {
  return -(Math.cos(Math.PI * p) - 1) / 2;
}

interface PendulumAnimationProps {
  isPlaying: boolean;
  getScheduler: () => MetronomeScheduler;
}

// Reads the audio clock directly every frame rather than reacting to React
// state, per CLAUDE.md's animation-sync rule — the rotation is written
// straight to the SVG group's transform attribute, bypassing render entirely.
export function PendulumAnimation({ isPlaying, getScheduler }: PendulumAnimationProps) {
  const rodRef = useRef<SVGGElement | null>(null);

  useEffect(() => {
    let rafId: number;

    function frame() {
      const rod = rodRef.current;
      if (rod) {
        rod.setAttribute('transform', `rotate(${computeAngle(isPlaying, getScheduler)} ${PIVOT.x} ${PIVOT.y})`);
      }
      rafId = requestAnimationFrame(frame);
    }

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [isPlaying, getScheduler]);

  return (
    <div className="pendulum">
      <svg viewBox="0 0 200 200" className="pendulum__svg">
        <line x1={PIVOT.x - 34} y1={PIVOT.y} x2={PIVOT.x + 34} y2={PIVOT.y} className="pendulum__base" />
        <g ref={rodRef} transform={`rotate(0 ${PIVOT.x} ${PIVOT.y})`}>
          <line x1={PIVOT.x} y1={PIVOT.y} x2={PIVOT.x} y2={BOB_Y} className="pendulum__rod" />
          <circle cx={PIVOT.x} cy={BOB_Y} r={BOB_RADIUS} className="pendulum__bob" />
        </g>
        <circle cx={PIVOT.x} cy={PIVOT.y} r={5} className="pendulum__pivot" />
      </svg>
    </div>
  );
}

function computeAngle(isPlaying: boolean, getScheduler: () => MetronomeScheduler): number {
  if (!isPlaying) return REST_ANGLE;

  const now = getAudioContext().currentTime;
  let prev: ScheduledBeat | null = null;
  let next: ScheduledBeat | null = null;
  for (const beat of getScheduler().getRecentBeats()) {
    if (beat.time <= now) prev = beat;
    else if (next === null) next = beat;
  }

  if (!prev) return REST_ANGLE;

  const fromExtreme = prev.beatNumber % 2 === 0 ? -AMPLITUDE_DEG : AMPLITUDE_DEG;
  if (!next) return fromExtreme;

  const toExtreme = -fromExtreme;
  const progress = Math.min(1, Math.max(0, (now - prev.time) / (next.time - prev.time)));
  return fromExtreme + (toExtreme - fromExtreme) * easeInOutSine(progress);
}
