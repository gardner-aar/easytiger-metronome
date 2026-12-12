import { useEffect, useRef } from 'react';
import { getAudioContext } from '../audio/audioEngine';
import type { MetronomeScheduler } from '../audio/scheduler';
import { useAnimView } from './animLayout';
import { mostRecentBeat } from './animTiming';
import './animCommon.css';

// The count number in the animation area's top-right corner (2026-12-11, first
// the Pendulum's own; shared with the Model Train 2026-12-12): the most recent
// beat's position in the bar, from each click to the next. Hidden while
// stopped and with Count off. Quiet, every number alike -- the downbeat isn't
// marked (Flash Downbeat does that, if it's on).
//
// An overlay an animation renders inside its own root (which the stage
// positions absolutely), drawn in the same view units as the SVG animations
// (animLayout.ts), so it's the same size whichever animation shows it. Its own
// rAF loop on the audio clock, writing the number straight to the DOM.

// From the view's right and top edges to the number's center, in view units.
const INSET_X = 22;
const INSET_Y = 26;

interface CornerCountProps {
  isPlaying: boolean;
  getScheduler: () => MetronomeScheduler;
}

export function CornerCount({ isPlaying, getScheduler }: CornerCountProps) {
  const [wrapRef, view] = useAnimView<HTMLDivElement>();
  const textRef = useRef<SVGTextElement | null>(null);
  const isPlayingRef = useRef(isPlaying);
  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    let rafId: number;
    // What's showing ('' = hidden), so a frame only writes a change.
    let shown = '';
    function frame() {
      let label = '';
      if (isPlayingRef.current) {
        const beat = mostRecentBeat(getScheduler, getAudioContext().currentTime);
        if (beat && beat.countPosition !== null) label = String(beat.countPosition);
      }
      const text = textRef.current;
      if (text && label !== shown) {
        shown = label;
        text.textContent = label;
      }
      rafId = requestAnimationFrame(frame);
    }
    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [getScheduler]);

  return (
    <div className="anim-corner-count" ref={wrapRef} aria-hidden="true">
      <svg viewBox={`0 0 ${view.w} ${view.h}`} preserveAspectRatio="xMidYMid meet">
        <text
          ref={textRef}
          x={view.w - INSET_X}
          y={INSET_Y}
          textAnchor="middle"
          dominantBaseline="central"
          className="anim-corner-count__num"
        />
      </svg>
    </div>
  );
}
