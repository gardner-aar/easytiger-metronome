import { useEffect, useRef } from 'react';
import { getAudioContext } from '../audio/audioEngine';
import type { CountValue, MetronomeScheduler, SubdivisionValue } from '../audio/scheduler';
import { debug } from '../debug/log';
import { PAGE_DOTS_CLEARANCE_Y } from './animLayout';
import { mostRecentBeat, subdivisionFractions } from './animTiming';
import './animCommon.css';
import './OrbitAnimation.css';

// See PendulumAnimation.tsx's own comment on this constant/pattern -- same
// stale-closure risk applies here (`useEffect(..., [getScheduler])`).
const HEARTBEAT_INTERVAL_MS = 1000;

// ---------------------------------------------------------------------------
// Ported from docs/animations/metronome-orbit-prototype-v19.html (a standalone
// canvas/IIFE lab, not meant to be dropped in as-is). Geometry constants below
// are the prototype's own slider/toggle DEFAULTS, hardcoded here rather than
// exposed as Settings knobs -- this animation has no configurable Advanced
// settings, unlike the Pendulum/Box-Dots. LINE_THICKNESS (in
// OrbitAnimation.css) is the one deliberate departure from the prototype's
// own default.
//
// Same viewBox as PendulumAnimation.tsx/BoxDotsAnimation.tsx so the Animation
// Area doesn't visibly resize when swiping between animations.
// ---------------------------------------------------------------------------
const VIEW_W = 240;
const VIEW_H = 220;
const CENTER_X = VIEW_W / 2;

// Every shape spans from SHAPE_TOP_Y down to just above the page dots
// (animLayout.ts) -- the oval puts beat 1 at bottom-center, right
// where the dots sit, and the square's and triangle's bottom edges crossed
// them on short frames. SHAPE_R is half the square's side (the prototype's
// SIZE default was 60); the top margin leaves room for the cursor dot at the
// top corners.
const SHAPE_TOP_Y = 22;
const SHAPE_BOTTOM_Y = VIEW_H - PAGE_DOTS_CLEARANCE_Y;
const SHAPE_R = (SHAPE_BOTTOM_Y - SHAPE_TOP_Y) / 2;
// The shapes' vertical center (the viewBox's own is VIEW_H / 2).
const CENTER_Y = SHAPE_TOP_Y + SHAPE_R;

const ELLIPSE_RX_RATIO = 0.45; // Count=2's horizontal radius as a fraction of SHAPE_R

// Count=Off is a horizontal line the length of the square's side: its one
// click point (the beat dot) at the LEFT end, and a receiver -- a hole the
// cursor drops into -- at the RIGHT end. Like a conveyor belt: each cursor
// leaves the dot on its click, travels right over the beat at full strength,
// and on the next click sinks into the hole (see LINE_SINK_MS) while the next
// one spawns on the dot. It used to be a circle, but a single click on a loop
// had the cursor racing round with nothing to mark, and with no downbeat
// Count=Off isn't the same kind of shape as the others anyway.
const LINE_LEFT_X = CENTER_X - SHAPE_R;
const LINE_RIGHT_X = CENTER_X + SHAPE_R;
// On each click: the arriving cursor shrinks away into the hole over
// LINE_SINK_MS, and the new one grows in on the dot over LINE_SPAWN_MS (each
// capped at a quarter of the beat, for fast tempos). Timed on the audio clock
// from the click. The first click after Play has no cursor arriving, so
// nothing sinks.
const LINE_SINK_MS = 180;
const LINE_SPAWN_MS = 120;

// The equilateral triangle (base width 2R) is shorter than the square, so it
// is shifted up by this much to center it vertically in the viewBox.
const TRIANGLE_SHIFT_Y = SHAPE_R * (1 - Math.sqrt(3) / 2);

const CURSOR_DOT_R = 12; // CURSOR DOT SIZE slider default
// The Count=Off receiver hole: just bigger than the cursor, so the cursor
// visibly fits inside it as it arrives.
const LINE_HOLE_R = CURSOR_DOT_R + 3;
const VERTEX_DOT_R = 8; // VERTEX DOT SIZE slider default
// Subdivision marks are small dots on the outline (they were tick lines,
// which read as jagged, and whose angle never sat well on the curve of the
// oval). Well under VERTEX_DOT_R, so they can't be mistaken for beats.
const SUB_DOT_R = 3.5;
const SHORT_SUB_DOT_RATIO = 0.75; // Sub=4's 1st/3rd dots vs. the middle one

const CURSOR_FADE_MS = 300; // On Stop, the cursor fades out in place over this long.
// Not a prototype slider -- BoxDotsAnimation.tsx's own on-device testing
// found <300ms reads as a flash, not a fade (see its halo comments), so the
// vertex click-flash here uses that same figure rather than the prototype's
// untested internal default (150ms).
const FLASH_MS = 300;

// How far a vertex's halo ring extends past the dot, as a fraction of the
// dot's diameter -- BoxDotsAnimation.tsx's HALO_PAD_RATIO. The halo used to
// have the dot's own radius, so the dot covered it completely.
const HALO_PAD_RATIO = 0.32;
const VERTEX_HALO_R = VERTEX_DOT_R * (1 + 2 * HALO_PAD_RATIO);

const SVG_NS = 'http://www.w3.org/2000/svg';

type DotEl = SVGCircleElement;

interface Layout {
  vertexCount: number;
  vertexDots: DotEl[];
  vertexHalos: DotEl[];
  // What this layout was actually built for -- lets ensureLayoutFor cheaply
  // detect "still matches" vs. "needs a rebuild" without redoing the DOM
  // work every frame.
  count: CountValue;
  subdivision: SubdivisionValue;
  swing: boolean;
}

// Rebuilds the shape outline, subdivision dots, and vertex dots for a given
// Count/Subdivision/Swing. Pure DOM construction, no React/props involved --
// callers decide what triple to build for for (see ensureLayoutFor).
function buildLayout(
  count: CountValue,
  subdivision: SubdivisionValue,
  swing: boolean,
  shapePath: SVGPathElement,
  vertexGroup: SVGGElement,
  subDotGroup: SVGGElement,
  clearFlashTimeouts: () => void,
): Layout {
  shapePath.setAttribute('d', shapePathD(count));

  vertexGroup.innerHTML = '';
  subDotGroup.innerHTML = '';
  clearFlashTimeouts();

  if (count === null) {
    const hole = document.createElementNS(SVG_NS, 'circle');
    hole.setAttribute('cx', String(LINE_RIGHT_X));
    hole.setAttribute('cy', String(CENTER_Y));
    hole.setAttribute('r', String(LINE_HOLE_R));
    hole.setAttribute('class', 'orbit__hole');
    vertexGroup.appendChild(hole);
  }

  const vertexCount = getVertexCount(count);
  const vertexDots: DotEl[] = [];
  const vertexHalos: DotEl[] = [];
  for (let k = 0; k < vertexCount; k++) {
    const p = vertexPoint(count, k);
    // With a Count, vertex 0 is count position 1 -- the accented downbeat,
    // drawn in the downbeat hue (--anim-downbeat) even at rest, so "the bar
    // starts here" reads before Play. Count=Off has no downbeat.
    const isDownbeat = count !== null && k === 0;

    const halo = document.createElementNS(SVG_NS, 'circle');
    halo.setAttribute('cx', String(p.x));
    halo.setAttribute('cy', String(p.y));
    halo.setAttribute('r', String(VERTEX_HALO_R));
    halo.setAttribute('class', isDownbeat ? 'orbit__dot-halo orbit__dot-halo--downbeat' : 'orbit__dot-halo');
    vertexGroup.appendChild(halo);
    vertexHalos.push(halo);

    const dot = document.createElementNS(SVG_NS, 'circle');
    dot.setAttribute('cx', String(p.x));
    dot.setAttribute('cy', String(p.y));
    dot.setAttribute('r', String(VERTEX_DOT_R));
    dot.setAttribute('class', isDownbeat ? 'orbit__dot orbit__dot--downbeat' : 'orbit__dot');
    vertexGroup.appendChild(dot);
    vertexDots.push(dot);
  }

  // Static reference marks only -- subdivision dots never flash (unlike the
  // vertex dots), so there's no paired halo element here. Each sits exactly
  // where the cursor will be when that subdivision clicks.
  const fractions = subdivisionFractions(subdivision, swing);
  for (let e = 0; e < vertexCount; e++) {
    for (let i = 0; i < fractions.length; i++) {
      const p = cursorXY(count, e, fractions[i]);
      const dot = document.createElementNS(SVG_NS, 'circle');
      dot.setAttribute('cx', String(p.x));
      dot.setAttribute('cy', String(p.y));
      dot.setAttribute('r', String(getSubDotRadius(i, subdivision)));
      dot.setAttribute('class', 'orbit__sub-dot');
      subDotGroup.appendChild(dot);
    }
  }

  return { vertexCount, vertexDots, vertexHalos, count, subdivision, swing };
}

interface OrbitAnimationProps {
  isPlaying: boolean;
  getScheduler: () => MetronomeScheduler;
  count: CountValue;
  subdivision: SubdivisionValue;
  swing: boolean;
}

// Reads the audio clock directly every frame per CLAUDE.md's animation-sync
// rule.
//
// Geometry (shape outline, subdivision dots, vertex dots) is rebuilt by
// ensureLayoutFor, called from inside the rAF loop itself using whichever
// beat the loop is *already* about to render -- not from a separate
// React-prop-driven effect. That used to be two independently-clocked
// mechanisms: a `useEffect([count, subdivision, swing])` rebuilding geometry
// whenever those PROPS changed (routed through useActivePattern's own
// separate rAF+state polling loop, gated to "whatever's really sounding"),
// and this component's own rAF loop separately reading `getRecentBeats()`
// directly to decide the cursor/count-number for whichever beat just
// sounded. Both are gated to the same audio-clock instant in principle, but
// the props path requires an extra React render round-trip that the direct
// scheduler read doesn't -- so this loop could (and on-device, reliably did)
// detect a transition beat and draw its count-number/cursor a frame before
// React had re-rendered with the matching new shape/vertexCount, using the
// still-stale prop. Since that draw only happens once per beat (gated on
// `beat.time` changing), the wrong result stuck until the *next* beat's own
// draw fixed it, not just for a frame. Deriving geometry from the same beat
// object driving everything else removes the second clock entirely.
export function OrbitAnimation({ isPlaying, getScheduler, count, subdivision, swing }: OrbitAnimationProps) {
  const shapePathRef = useRef<SVGPathElement | null>(null);
  const vertexGroupRef = useRef<SVGGElement | null>(null);
  const subDotGroupRef = useRef<SVGGElement | null>(null);
  const countNumRef = useRef<SVGTextElement | null>(null);
  const cursorRef = useRef<SVGCircleElement | null>(null);
  const fadeCursorRef = useRef<SVGCircleElement | null>(null);
  const layoutRef = useRef<Layout | null>(null);

  const isPlayingRef = useRef(isPlaying);
  useEffect(() => {
    isPlayingRef.current = isPlaying;
  }, [isPlaying]);

  // Live prop mirrors for the rAF loop -- only actually used as a fallback,
  // for whenever no beat data is available yet to derive geometry from (not
  // playing, or playing but not a single beat has sounded since mount): see
  // ensureLayoutFor.
  const countRef = useRef(count);
  const subdivisionRef = useRef(subdivision);
  const swingRef = useRef(swing);
  useEffect(() => {
    countRef.current = count;
    subdivisionRef.current = subdivision;
    swingRef.current = swing;
  }, [count, subdivision, swing]);

  // Pending "just clicked" flash timeouts for vertex dots, keyed by vertex
  // index. Cleared (not just left to fire on detached elements) on every
  // geometry rebuild and on unmount.
  const flashTimeoutsRef = useRef<Map<number, ReturnType<typeof setTimeout>>>(new Map());

  function clearFlashTimeouts() {
    for (const id of flashTimeoutsRef.current.values()) clearTimeout(id);
    flashTimeoutsRef.current.clear();
  }

  // The single place geometry gets (re)built, for either state: while
  // playing, called every rAF frame with whatever beat is currently driving
  // the display, so geometry and the beat it's drawn for can never disagree;
  // while stopped, called with the live prop values instead (matching the
  // Goal's "not running -> changes take effect immediately", and there's no
  // beat to derive from anyway). Cheap to call every frame -- it only
  // touches the DOM when the target triple actually differs from what's
  // already built.
  function ensureLayoutFor(targetCount: CountValue, targetSubdivision: SubdivisionValue, targetSwing: boolean): Layout | null {
    const current = layoutRef.current;
    if (current && current.count === targetCount && current.subdivision === targetSubdivision && current.swing === targetSwing) {
      return current;
    }
    const shapePath = shapePathRef.current;
    const vertexGroup = vertexGroupRef.current;
    const subDotGroup = subDotGroupRef.current;
    if (!shapePath || !vertexGroup || !subDotGroup) return null;
    const built = buildLayout(targetCount, targetSubdivision, targetSwing, shapePath, vertexGroup, subDotGroup, clearFlashTimeouts);
    layoutRef.current = built;
    return built;
  }

  // Motion state -- refs, not React state, since they're mutated every frame
  // (see CLAUDE.md's animation-sync rule) and must persist across renders.
  const lastBeatTimeRef = useRef<number | null>(null);
  const lastCursorXYRef = useRef({ x: CENTER_X, y: CENTER_Y });
  const wasPlayingRef = useRef(false);

  // Fade-out-on-Stop state -- the cursor freezes in place and fades rather
  // than snapping to a rest position.
  const fadeStartRef = useRef<number | null>(null);
  const fadeXYRef = useRef({ x: CENTER_X, y: CENTER_Y });
  // Whether the current beat's click has a cursor arriving at Count=Off's
  // hole to sink (false for the first click after Play).
  const lineSinkRef = useRef(false);

  // While stopped, keep geometry in sync with the live prop selections --
  // matching the Goal's "not running -> changes take effect immediately".
  // While playing, this is a no-op (checked via the ref, not a dependency,
  // so Play/Stop toggling alone doesn't tear this down): the rAF loop below
  // owns geometry then, rebuilding it from whichever beat is actually
  // driving the display so the two can never disagree (see ensureLayoutFor).
  useEffect(() => {
    if (isPlayingRef.current) return;
    ensureLayoutFor(count, subdivision, swing);
    return () => {
      layoutRef.current = null;
      clearFlashTimeouts();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [count, subdivision, swing]);

  useEffect(() => {
    let rafId: number;
    let lastHeartbeatAt = 0;

    function setCursorVisible(el: SVGCircleElement | null, x: number, y: number) {
      if (!el) return;
      el.setAttribute('cx', String(x));
      el.setAttribute('cy', String(y));
      el.classList.add('orbit__cursor--visible');
      lastCursorXYRef.current = { x, y };
    }

    function setCursorHidden(el: SVGCircleElement | null) {
      if (!el) return;
      el.classList.remove('orbit__cursor--visible');
    }

    // Count=Off's line, on each click: the arriving cursor (the ghost, left
    // at the hole) shrinks into the hole while the cursor grows in on the dot
    // (see LINE_SINK_MS). Every other shape is a closed loop and needs none
    // of this, so it resets the cursor's size and hides the ghost. Stays out
    // of the way while the Stop fade owns the ghost.
    function applyLineConveyor(el: SVGCircleElement | null, count: CountValue, sinceClick: number, secondsPerBeat: number) {
      if (!el) return;
      const ghost = fadeCursorRef.current;
      const ghostFree = ghost && fadeStartRef.current === null;
      if (count !== null) {
        el.setAttribute('r', String(CURSOR_DOT_R));
        if (ghostFree) ghost.style.opacity = '0';
        return;
      }
      const spawnSec = Math.min(LINE_SPAWN_MS / 1000, secondsPerBeat / 4);
      const grow = Math.min(1, Math.max(0, sinceClick / spawnSec));
      el.setAttribute('r', String(CURSOR_DOT_R * (1 - (1 - grow) * (1 - grow))));
      if (ghostFree) {
        const sinkSec = Math.min(LINE_SINK_MS / 1000, secondsPerBeat / 4);
        const t = Math.min(1, Math.max(0, sinceClick / sinkSec));
        const sinking = lineSinkRef.current && t < 1;
        ghost.classList.remove('orbit__cursor--downbeat');
        ghost.setAttribute('cx', String(LINE_RIGHT_X));
        ghost.setAttribute('cy', String(CENTER_Y));
        // Ease-in: it drops away slowly at first, then quickly, like falling in.
        ghost.setAttribute('r', String(CURSOR_DOT_R * (1 - t * t)));
        ghost.style.opacity = sinking ? '1' : '0';
      }
    }

    function flashVertex(layout: Layout, idx: number) {
      const dot = layout.vertexDots[idx];
      const halo = layout.vertexHalos[idx];
      if (!dot) return;
      const pending = flashTimeoutsRef.current.get(idx);
      if (pending) clearTimeout(pending);
      dot.classList.add('orbit__dot--active');
      halo?.classList.add('orbit__dot-halo--active');
      const id = setTimeout(() => {
        dot.classList.remove('orbit__dot--active');
        halo?.classList.remove('orbit__dot-halo--active');
        flashTimeoutsRef.current.delete(idx);
      }, FLASH_MS);
      flashTimeoutsRef.current.set(idx, id);
    }

    function frame() {
      const nowMs = performance.now();
      if (nowMs - lastHeartbeatAt >= HEARTBEAT_INTERVAL_MS) {
        lastHeartbeatAt = nowMs;
        debug('[orbit] frame loop alive, playing=', isPlayingRef.current);
      }

      const cursorEl = cursorRef.current;
      const playing = isPlayingRef.current;
      const wasPlaying = wasPlayingRef.current;
      wasPlayingRef.current = playing;

      // Falling edge (Stop pressed): freeze the cursor's last-drawn position
      // into a fade-out ghost rather than letting it snap to a rest position.
      if (wasPlaying && !playing) {
        fadeXYRef.current = { ...lastCursorXYRef.current };
        cursorEl?.setAttribute('r', String(CURSOR_DOT_R));
        fadeCursorRef.current?.setAttribute('r', String(CURSOR_DOT_R));
        fadeCursorRef.current?.classList.toggle(
          'orbit__cursor--downbeat',
          cursorEl?.classList.contains('orbit__cursor--downbeat') ?? false,
        );
        fadeStartRef.current = performance.now();
        lastBeatTimeRef.current = null;
        setCursorHidden(cursorEl);
        hideCountNum(countNumRef.current);
      }

      const now = getAudioContext().currentTime;

      if (!playing) {
        setCursorHidden(cursorEl);
      } else {
        const scheduler = getScheduler();
        const beat = mostRecentBeat(getScheduler, now);
        // Derive geometry from the SAME beat driving everything else below,
        // not from the (possibly one-render-cycle-stale) count/subdivision/
        // swing props -- see this component's header comment. Falls back to
        // the live props only in the narrow window right after Play starts,
        // before any beat has sounded yet at all.
        const layout = beat
          ? ensureLayoutFor(beat.count, beat.subdivision, beat.swing)
          : ensureLayoutFor(countRef.current, subdivisionRef.current, swingRef.current);

        if (!beat || !layout) {
          lastBeatTimeRef.current = null;
          setCursorHidden(cursorEl);
          hideCountNum(countNumRef.current);
        } else {
          // beatNumber is already a correct, reset-aware 0-indexed position
          // (the scheduler applies the Count-change transition rules itself
          // -- see scheduler.ts's advanceBeat) -- the modulo here is just
          // defensive, matching BoxDotsAnimation.tsx's own `% boxCount`.
          const edgeIndex = beat.beatNumber % layout.vertexCount;

          if (lastBeatTimeRef.current !== beat.time) {
            lineSinkRef.current = lastBeatTimeRef.current !== null;
            lastBeatTimeRef.current = beat.time;
            flashVertex(layout, edgeIndex);
            // The cursor travels beat 1's edge in the downbeat color.
            cursorEl?.classList.toggle('orbit__cursor--downbeat', beat.countPosition === 1);
            if (beat.count !== null) {
              showCountNum(countNumRef.current, beat.count, beat.countPosition ?? edgeIndex + 1);
            } else {
              hideCountNum(countNumRef.current);
            }
          }

          const secondsPerBeat = 60 / scheduler.getBpm();
          const frac = Math.min(1, Math.max(0, (now - beat.time) / secondsPerBeat));
          const p = cursorXY(beat.count, edgeIndex, frac);
          setCursorVisible(cursorEl, p.x, p.y);
          applyLineConveyor(cursorEl, beat.count, now - beat.time, secondsPerBeat);
        }
      }

      // Cursor transition: a brief fade-out ghost at a frozen position,
      // rather than the cursor instantly disappearing/jumping on Stop.
      const fadeStart = fadeStartRef.current;
      const fadeEl = fadeCursorRef.current;
      if (fadeStart !== null && fadeEl) {
        const age = performance.now() - fadeStart;
        if (age < CURSOR_FADE_MS) {
          fadeEl.setAttribute('cx', String(fadeXYRef.current.x));
          fadeEl.setAttribute('cy', String(fadeXYRef.current.y));
          fadeEl.style.opacity = String(1 - age / CURSOR_FADE_MS);
        } else {
          fadeStartRef.current = null;
          fadeEl.style.opacity = '0';
        }
      }

      rafId = requestAnimationFrame(frame);
    }

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      clearFlashTimeouts();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [getScheduler]);

  return (
    <div className="orbit">
      <svg viewBox={`0 0 ${VIEW_W} ${VIEW_H}`} className="orbit__svg" preserveAspectRatio="xMidYMid meet">
        <path ref={shapePathRef} className="orbit__shape" />
        <g ref={subDotGroupRef} />
        <g ref={vertexGroupRef} />
        <text ref={countNumRef} textAnchor="middle" dominantBaseline="middle" className="anim-count-num" />
        <circle ref={fadeCursorRef} r={CURSOR_DOT_R} className="orbit__cursor orbit__cursor--fade" style={{ opacity: 0 }} />
        <circle ref={cursorRef} r={CURSOR_DOT_R} className="orbit__cursor" />
      </svg>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Shape geometry. Count=2 is an ellipse, one full lap split across its two
// beats; Count 3/4 use straight-line interpolation between polygon vertices.
// Count=Off (null) is the one special case: an open horizontal line the
// cursor crosses left to right into a receiver hole, the next cursor
// spawning on the dot at the left on each click (applyLineConveyor).
// Direction is hardcoded counter-clockwise (no toggle) per product direction.
// ---------------------------------------------------------------------------

function getVertexCount(count: CountValue): number {
  if (count === null) return 1;
  if (count === 2) return 2;
  return count;
}

const ELLIPSE_RX = SHAPE_R * ELLIPSE_RX_RATIO;
const ELLIPSE_RY = SHAPE_R;

// The oval (Count=2) starts at bottom-CENTER (angle 0): beat 1 sits at the
// bottom, like a conductor's downbeat, and beat 2 at the top. Increasing
// angle moves right first -- counterclockwise on screen, the same way round
// as the polygons (bottom-left -> bottom-right -> up).
function ellipsePoint(angle: number): { x: number; y: number } {
  return { x: CENTER_X + ELLIPSE_RX * Math.sin(angle), y: CENTER_Y + ELLIPSE_RY * Math.cos(angle) };
}

function getPolygonVertices(count: 3 | 4): { x: number; y: number }[] {
  const cx = CENTER_X;
  const R = SHAPE_R;
  if (count === 3) {
    const cy = CENTER_Y - TRIANGLE_SHIFT_Y;
    const apexY = cy + R - R * Math.sqrt(3); // equilateral, base width 2R
    return [
      { x: cx - R, y: cy + R },
      { x: cx + R, y: cy + R },
      { x: cx, y: apexY },
    ];
  }
  const cy = CENTER_Y;
  return [
    { x: cx - R, y: cy + R },
    { x: cx + R, y: cy + R },
    { x: cx + R, y: cy - R },
    { x: cx - R, y: cy - R },
  ];
}

function vertexPoint(count: CountValue, index: number): { x: number; y: number } {
  if (count === null) return { x: LINE_LEFT_X, y: CENTER_Y };
  if (count === 2) return ellipsePoint(index * Math.PI);
  return getPolygonVertices(count)[index];
}

// Where the cursor sits at `frac` (0..1) through edge/slot `edgeIndex`.
// On the Count=Off line, left (the dot, where it clicks) to right.
function cursorXY(count: CountValue, edgeIndex: number, frac: number): { x: number; y: number } {
  if (count === null) return { x: LINE_LEFT_X + (LINE_RIGHT_X - LINE_LEFT_X) * frac, y: CENTER_Y };
  if (count === 2) return ellipsePoint((edgeIndex + frac) * Math.PI);
  const v = getPolygonVertices(count);
  const n = v.length;
  const p1 = v[edgeIndex % n];
  const p2 = v[(edgeIndex + 1) % n];
  return { x: p1.x + (p2.x - p1.x) * frac, y: p1.y + (p2.y - p1.y) * frac };
}

function shapePathD(count: CountValue): string {
  // Stops at the hole's rim, so it doesn't show through the hole's shaded fill.
  if (count === null) return `M ${LINE_LEFT_X} ${CENTER_Y} L ${LINE_RIGHT_X - LINE_HOLE_R} ${CENTER_Y}`;
  if (count === 2) {
    const left = { x: CENTER_X - ELLIPSE_RX, y: CENTER_Y };
    const right = { x: CENTER_X + ELLIPSE_RX, y: CENTER_Y };
    return (
      `M ${left.x} ${left.y} ` +
      `A ${ELLIPSE_RX} ${ELLIPSE_RY} 0 0 1 ${right.x} ${right.y} ` +
      `A ${ELLIPSE_RX} ${ELLIPSE_RY} 0 0 1 ${left.x} ${left.y} Z`
    );
  }
  const v = getPolygonVertices(count);
  return `M ${v[0].x} ${v[0].y} ` + v.slice(1).map((p) => `L ${p.x} ${p.y}`).join(' ') + ' Z';
}

// Sub=4 always produces exactly 3 dots; the 1st and 3rd are drawn a little
// smaller than the middle one (the "and").
function getSubDotRadius(index: number, subdivision: SubdivisionValue): number {
  if (subdivision === 4 && (index === 0 || index === 2)) return SUB_DOT_R * SHORT_SUB_DOT_RATIO;
  return SUB_DOT_R;
}

// The equilateral triangle's base/apex aren't symmetric around CENTER_Y (the
// apex sits closer to it than the base does), so CENTER_Y alone reads as too
// high; its centroid -- which is also the incenter for an equilateral
// triangle -- is the visually-centered point instead.
function countNumY(count: CountValue): number {
  if (count === 3) return CENTER_Y - TRIANGLE_SHIFT_Y + (SHAPE_R * (3 - Math.sqrt(3))) / 3;
  return CENTER_Y;
}

function showCountNum(el: SVGTextElement | null, count: CountValue, countPosition: number): void {
  if (!el) return;
  el.setAttribute('x', String(CENTER_X));
  el.setAttribute('y', String(countNumY(count)));
  el.textContent = String(countPosition);
  el.classList.add('anim-count-num--on');
  el.classList.toggle('anim-count-num--downbeat', countPosition === 1);
}

function hideCountNum(el: SVGTextElement | null): void {
  if (!el) return;
  el.textContent = '';
  el.classList.remove('anim-count-num--on');
}
