import { useEffect, useLayoutEffect, useRef } from 'react';
import { getAudioContext } from '../audio/audioEngine';
import type { CountValue, MetronomeScheduler, SubdivisionValue } from '../audio/scheduler';
import { CLICK_FLASH_SEC, mostRecentBeat, mostRecentSlice } from './animTiming';
import './animCommon.css';
import './BeatCounter.css';

// The Beat Counter (Settings > Animation, 2026-09-26): a strip across the top
// of the animation area -- each beat's number followed by one dot per
// subdivision click ("1 . . 2 . . 3 . ."). Rendered by MainScreen above
// whichever animation is showing, so every animation gets it -- except with
// Count and Sub both off, where it would be a lone dot (MainScreen hides it).
// The Visual sheet calls it Show Count # and Subdivision Dots (Show Count &
// Subdiv until 2026-10-12); the Visual pill says #Dots, # or Dots.
//
// Everything starts dark; each click lights as it sounds and stays lit to the
// end of the bar, and the downbeat drops back to just "1" lit. (A "Start All
// Lit" option -- everything lit, darkening as the bar played -- was tried and
// removed 2026-09-27: lighting up reads better.)
//
// Evenly spaced even with Swing on: it's a counter, not a timeline.
// Count Off has no bar, so it's one beat's worth -- just the Sub's dots, one
// per click (2026-10-09; a larger beat dot then the rest until 2026-10-06) --
// restarting every beat.

// viewBox units. The SVG scales to the row's height (or its width, for a long
// Count 4 x Sub 4 row in a narrow frame).
const H = 30;
const NUM_W = 20;
const DOT_W = 14;
const GROUP_GAP = 6;
const DOT_R = 3.5;
// The click that just sounded, for CLICK_FLASH_SEC.
const CURRENT_SCALE = 1.3;

interface Item {
  kind: 'num' | 'dot';
  x: number;
  label?: string;
}

function buildItems(count: CountValue, subdivision: SubdivisionValue): { items: Item[]; width: number } {
  const beats = count ?? 1;
  const sub = subdivision ?? 1;
  const items: Item[] = [];
  let x = 0;
  for (let b = 0; b < beats; b++) {
    if (b > 0) x += GROUP_GAP;
    if (count === null) {
      // The beat's own click, a dot like the rest.
      items.push({ kind: 'dot', x: x + DOT_W / 2 });
      x += DOT_W;
    } else {
      items.push({ kind: 'num', x: x + NUM_W / 2, label: String(b + 1) });
      x += NUM_W;
    }
    for (let s = 1; s < sub; s++) {
      items.push({ kind: 'dot', x: x + DOT_W / 2 });
      x += DOT_W;
    }
  }
  return { items, width: x };
}

interface BeatCounterProps {
  isPlaying: boolean;
  getScheduler: () => MetronomeScheduler;
  count: CountValue;
  subdivision: SubdivisionValue;
}

// Like the animations, lighting is read from the audio clock every frame
// (CLAUDE.md's animation-sync rule) and written straight to the DOM; React only
// renders the row's structure, which changes when Count/Subdivision do (the
// gated pattern, so a queued change lands when the audio does).
export function BeatCounter({ isPlaying, getScheduler, count, subdivision }: BeatCounterProps) {
  const { items, width } = buildItems(count, subdivision);
  const svgRef = useRef<SVGSVGElement | null>(null);
  // The row's item elements in order, re-read whenever the structure changes;
  // the frame loop (keyed only on getScheduler) reads them through this ref.
  const itemEls = useRef<Element[]>([]);
  const subRef = useRef(subdivision ?? 1);

  useLayoutEffect(() => {
    itemEls.current = svgRef.current ? Array.from(svgRef.current.querySelectorAll('.beat-counter__item')) : [];
    subRef.current = subdivision ?? 1;
  }, [count, subdivision]);

  const isPlayingRef = useRef(isPlaying);
  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  useEffect(() => {
    let rafId: number;
    // Last state written per element, so a frame only touches what changed.
    const shown = new WeakMap<Element, string>();

    function frame() {
      const els = itemEls.current;
      // -1: nothing played yet (the resting row, none current).
      let index = -1;
      let current = false;
      if (isPlayingRef.current) {
        const now = getAudioContext().currentTime;
        const beat = mostRecentBeat(getScheduler, now);
        if (beat) {
          const slice = mostRecentSlice(getScheduler, now);
          const sub = subRef.current;
          const onBeat = slice !== null && slice.time >= beat.time;
          const subIndex = onBeat ? Math.min(slice.subIndex, sub - 1) : 0;
          index = ((beat.countPosition ?? 1) - 1) * sub + subIndex;
          current = now - (onBeat ? slice.time : beat.time) < CLICK_FLASH_SEC;
        }
      }
      for (let i = 0; i < els.length; i++) {
        // What's still to come is dark.
        const dark = i > index;
        const state = dark ? 'dark' : i === index && current ? 'current' : 'lit';
        const el = els[i];
        if (shown.get(el) === state) continue;
        shown.set(el, state);
        el.classList.toggle('beat-counter__item--dark', state === 'dark');
        el.classList.toggle('beat-counter__item--current', state === 'current');
        // An SVG transform attribute, not CSS: each item is drawn around its
        // own 0,0 (inside a translated <g>), so a plain scale() grows it in
        // place. CSS transform-box: fill-box did the same on desktop, but
        // iOS Safari scaled SVG text about the SVG's origin instead, so each
        // number jumped sideways -- farther the further right it sat.
        if (state === 'current') el.setAttribute('transform', `scale(${CURRENT_SCALE})`);
        else el.removeAttribute('transform');
      }
      rafId = requestAnimationFrame(frame);
    }

    rafId = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(rafId);
  }, [getScheduler]);

  return (
    <div className="beat-counter">
      <svg
        ref={svgRef}
        className="beat-counter__svg"
        viewBox={`0 0 ${width} ${H}`}
        preserveAspectRatio="xMidYMid meet"
        aria-hidden="true"
      >
        {items.map((item, i) => (
          <g key={`${count}-${subdivision}-${i}`} transform={`translate(${item.x} ${H / 2})`}>
            {item.kind === 'num' ? (
              <text
                textAnchor="middle"
                dominantBaseline="central"
                className={
                  item.label === '1'
                    ? 'beat-counter__item beat-counter__num beat-counter__num--downbeat'
                    : 'beat-counter__item beat-counter__num'
                }
              >
                {item.label}
              </text>
            ) : (
              <circle r={DOT_R} className="beat-counter__item beat-counter__dot" />
            )}
          </g>
        ))}
      </svg>
    </div>
  );
}
