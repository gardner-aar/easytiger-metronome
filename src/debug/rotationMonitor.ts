import { PHONE_LANDSCAPE_QUERY } from '../mainScreen/layout';
import { info } from './log';

// Diagnostics for "rotating the phone sometimes pauses the screen or the
// click" (2026-10-05). Logs (info, so it lands in Settings > Advanced > Info
// Logs) each portrait/landscape flip, then watches animation frames for
// SAMPLE_MS to report how long the screen went without a frame. Read it next
// to the scheduler's `[scheduler] stall` lines, which use the same clock
// (the log's ISO timestamps): a stall line inside a rotation's window says
// the main thread was blocked long enough to starve the click queue.
//
// Only runs for a moment after a flip, so it costs nothing the rest of the
// time.
const SAMPLE_MS = 1500;

let installed = false;

export function installRotationMonitor(): void {
  if (installed) return;
  installed = true;

  let landscape = window.innerWidth > window.innerHeight;
  let sampling = false;

  const sample = (reason: string, flipAt: number) => {
    if (sampling || document.hidden) return;
    sampling = true;
    let frames = 0;
    let firstFrameMs: number | null = null;
    let maxGapMs = 0;
    let last = flipAt;
    const frame = (t: number) => {
      // rAF timestamps are the frame's start time, which can precede flipAt
      // by up to a frame; clamp so the first gap is never negative.
      const now = Math.max(t, flipAt);
      if (firstFrameMs === null) firstFrameMs = now - flipAt;
      maxGapMs = Math.max(maxGapMs, now - last);
      last = now;
      frames += 1;
      if (now - flipAt < SAMPLE_MS) {
        requestAnimationFrame(frame);
        return;
      }
      sampling = false;
      info(`[rotation] frames after ${reason}`, {
        firstFrameMs: Math.round(firstFrameMs),
        maxGapMs: Math.round(maxGapMs),
        frames,
        overMs: Math.round(now - flipAt),
      });
    };
    requestAnimationFrame(frame);
  };

  const onResize = () => {
    const next = window.innerWidth > window.innerHeight;
    if (next === landscape) return;
    landscape = next;
    const at = performance.now();
    info(`[rotation] -> ${next ? 'landscape' : 'portrait'}`, {
      w: window.innerWidth,
      h: window.innerHeight,
      phoneLandscapeLayout: window.matchMedia(PHONE_LANDSCAPE_QUERY).matches,
    });
    sample('resize', at);
  };
  window.addEventListener('resize', onResize);
}
