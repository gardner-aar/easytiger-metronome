import { useEffect, useRef } from 'react';
import { getAudioContext } from '../audio/audioEngine';
import type { CountValue, MetronomeScheduler, ScheduledBeat, SubdivisionValue } from '../audio/scheduler';
import { debug } from '../debug/log';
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
const CENTER_Y = VIEW_H / 2;

// SIZE slider default (25%) applied to the viewBox width -- unlike the
// prototype's dynamically-resizing canvas, our viewBox is a fixed coordinate
// space, so this radius is a plain constant rather than something recomputed
// on resize.
const SHAPE_R = VIEW_W * 0.25;

const ELLIPSE_RX_RATIO = 0.3; // Count=2's horizontal radius as a fraction of SHAPE_R
const CIRCLE_SIZE_RATIO = 0.5; // Count=Off's circle radius as a fraction of SHAPE_R

const CURSOR_DOT_R = 12; // CURSOR DOT SIZE slider default
const VERTEX_DOT_R = 8; // VERTEX DOT SIZE slider default
const TICK_LENGTH = 4; // TICK MARK LENGTH slider default
const SHORT_TICK_RATIO = 0.65; // Sub=4's 1st/3rd ticks vs. the middle one

const CURSOR_FADE_MS = 300; // On Stop, the cursor fades out in place over this long.
// Not a prototype slider -- BoxDotsAnimation.tsx's own on-device testing
// found <300ms reads as a flash, not a fade (see its halo comments), so the
// vertex click-flash here uses that same figure rather than the prototype's
// untested internal default (150ms).
const FLASH_MS = 300;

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

// Rebuilds the shape outline, subdivision ticks, and vertex dots for a given
// Count/Subdivision/Swing. Pure DOM construction, no React/props involved --
// callers decide what triple to build for for (see ensureLayoutFor).
function buildLayout(
  count: CountValue,
  subdivision: SubdivisionValue,
  swing: boolean,
  shapePath: SVGPathElement,
  vertexGroup: SVGGElement,
  tickGroup: SVGGElement,
  clearFlashTimeouts: () => void,
): Layout {
  shapePath.setAttribute('d', shapePathD(count));

  vertexGroup.innerHTML = '';
  tickGroup.innerHTML = '';
  clearFlashTimeouts();

  const vertexCount = getVertexCount(count);
  const vertexDots: DotEl[] = [];
  const vertexHalos: DotEl[] = [];
  for (let k = 0; k < vertexCount; k++) {
    const p = vertexPoint(count, k);

    const halo = document.createElementNS(SVG_NS, 'circle');
    halo.setAttribute('cx', String(p.x));
    halo.setAttribute('cy', String(p.y));
    halo.setAttribute('r', String(VERTEX_DOT_R));
    halo.setAttribute('class', 'orbit__dot-halo');
    vertexGroup.appendChild(halo);
    vertexHalos.push(halo);

    const dot = document.createElementNS(SVG_NS, 'circle');
    dot.setAttribute('cx', String(p.x));
    dot.setAttribute('cy', String(p.y));
    dot.setAttribute('r', String(VERTEX_DOT_R));
    dot.setAttribute('class', 'orbit__dot');
    vertexGroup.appendChild(dot);
    vertexDots.push(dot);
  }

  // Static reference marks only -- ticks never flash (unlike the vertex
  // dots), so there's no paired halo element here.
  const fractions = subdivisionFractions(subdivision, swing);
  for (let e = 0; e < vertexCount; e++) {
    for (let i = 0; i < fractions.length; i++) {
      const len = getTickLength(i, subdivision);
      const { p, nx, ny } = tickAt(count, e, fractions[i]);
      const line = document.createElementNS(SVG_NS, 'line');
      setTickLine(line, p, nx, ny, len);
      line.setAttribute('class', 'orbit__tick');
      tickGroup.appendChild(line);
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
// Geometry (shape outline, subdivision ticks, vertex dots) is rebuilt by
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
  const tickGroupRef = useRef<SVGGElement | null>(null);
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
    const tickGroup = tickGroupRef.current;
    if (!shapePath || !vertexGroup || !tickGroup) return null;
    const built = buildLayout(targetCount, targetSubdivision, targetSwing, shapePath, vertexGroup, tickGroup, clearFlashTimeouts);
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
      el?.classList.remove('orbit__cursor--visible');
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
            lastBeatTimeRef.current = beat.time;
            flashVertex(layout, edgeIndex);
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
        <g ref={tickGroupRef} />
        <g ref={vertexGroupRef} />
        <text ref={countNumRef} textAnchor="middle" dominantBaseline="middle" className="orbit__count-num" />
        <circle ref={fadeCursorRef} r={CURSOR_DOT_R} className="orbit__cursor orbit__cursor--fade" style={{ opacity: 0 }} />
        <circle ref={cursorRef} r={CURSOR_DOT_R} className="orbit__cursor" />
      </svg>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Shape geometry. Count=Off (null) and Count=2 share one continuous-loop
// mechanic (a circle is a 1-vertex loop, an ellipse a 2-vertex loop -- one
// full lap split evenly across nSlots beats); Count 3/4 use straight-line
// interpolation between polygon vertices. Keeping this unified (rather than
// per-shape special-cased) is deliberate -- see CLAUDE.md. Direction is
// hardcoded counter-clockwise (no toggle) per product direction.
// ---------------------------------------------------------------------------

function getVertexCount(count: CountValue): number {
  if (count === null) return 1;
  if (count === 2) return 2;
  return count;
}

function getEllipseRadii(count: 2 | null): { rx: number; ry: number } {
  if (count === null) return { rx: SHAPE_R * CIRCLE_SIZE_RATIO, ry: SHAPE_R * CIRCLE_SIZE_RATIO };
  return { rx: SHAPE_R * ELLIPSE_RX_RATIO, ry: SHAPE_R };
}

// Beat 1 must always be the vertex closest to the bottom-left corner, for
// consistency with the polygon shapes below (whose vertex 0 is always the
// literal bottom-left corner). A plain angle=0 reference point sits at
// bottom-CENTER for the ellipse/circle -- nowhere near bottom-left -- so
// vertex 0's angle is offset by 45° toward the left before applying the
// standard ellipse parametrization; ccw traversal then reads bottom-left ->
// top-right for Count=2's two vertices (top-right -> bottom-left for the
// return trip), or just sits bottom-left for Count=Off's single vertex.
const BOTTOM_LEFT_ANGLE = -Math.PI / 4;
function ellipsePoint(rx: number, ry: number, angle: number): { x: number; y: number } {
  const a = angle + BOTTOM_LEFT_ANGLE;
  return { x: CENTER_X + rx * Math.sin(a), y: CENTER_Y + ry * Math.cos(a) };
}

function getPolygonVertices(count: 3 | 4): { x: number; y: number }[] {
  const cx = CENTER_X;
  const cy = CENTER_Y;
  const R = SHAPE_R;
  if (count === 3) {
    const apexY = cy + R - R * Math.sqrt(3); // equilateral, base width 2R
    return [
      { x: cx - R, y: cy + R },
      { x: cx + R, y: cy + R },
      { x: cx, y: apexY },
    ];
  }
  return [
    { x: cx - R, y: cy + R },
    { x: cx + R, y: cy + R },
    { x: cx + R, y: cy - R },
    { x: cx - R, y: cy - R },
  ];
}

function vertexPoint(count: CountValue, index: number): { x: number; y: number } {
  if (count === null || count === 2) {
    const { rx, ry } = getEllipseRadii(count);
    const nSlots = count === null ? 1 : 2;
    const angle = index * ((2 * Math.PI) / nSlots);
    return ellipsePoint(rx, ry, angle);
  }
  return getPolygonVertices(count)[index];
}

// Where the cursor sits at `frac` (0..1) through edge/slot `edgeIndex`.
function cursorXY(count: CountValue, edgeIndex: number, frac: number): { x: number; y: number } {
  if (count === null || count === 2) {
    const { rx, ry } = getEllipseRadii(count);
    const nSlots = count === null ? 1 : 2;
    const slotAngle = (2 * Math.PI) / nSlots;
    return ellipsePoint(rx, ry, (edgeIndex + frac) * slotAngle);
  }
  const v = getPolygonVertices(count);
  const n = v.length;
  const p1 = v[edgeIndex % n];
  const p2 = v[(edgeIndex + 1) % n];
  return { x: p1.x + (p2.x - p1.x) * frac, y: p1.y + (p2.y - p1.y) * frac };
}

function shapePathD(count: CountValue): string {
  if (count === null || count === 2) {
    const { rx, ry } = getEllipseRadii(count);
    const left = { x: CENTER_X - rx, y: CENTER_Y };
    const right = { x: CENTER_X + rx, y: CENTER_Y };
    return (
      `M ${left.x} ${left.y} ` +
      `A ${rx} ${ry} 0 0 1 ${right.x} ${right.y} ` +
      `A ${rx} ${ry} 0 0 1 ${left.x} ${left.y} Z`
    );
  }
  const v = getPolygonVertices(count);
  return `M ${v[0].x} ${v[0].y} ` + v.slice(1).map((p) => `L ${p.x} ${p.y}`).join(' ') + ' Z';
}

// A tick's position + outward unit normal at fraction `f` along edge/slot
// `edgeIndex` -- perpendicular-to-edge for the polygon shapes, radial for
// the ellipse/circle (which isn't a straight edge).
function tickAt(
  count: CountValue,
  edgeIndex: number,
  f: number,
): { p: { x: number; y: number }; nx: number; ny: number } {
  if (count === null || count === 2) {
    const { rx, ry } = getEllipseRadii(count);
    const nSlots = count === null ? 1 : 2;
    const slotAngle = (2 * Math.PI) / nSlots;
    const angle = (edgeIndex + f) * slotAngle;
    return { p: ellipsePoint(rx, ry, angle), nx: Math.sin(angle), ny: Math.cos(angle) };
  }
  const v = getPolygonVertices(count);
  const n = v.length;
  const p1 = v[edgeIndex % n];
  const p2 = v[(edgeIndex + 1) % n];
  const p = { x: p1.x + (p2.x - p1.x) * f, y: p1.y + (p2.y - p1.y) * f };
  let dx = p2.x - p1.x;
  let dy = p2.y - p1.y;
  const len = Math.hypot(dx, dy) || 1;
  dx /= len;
  dy /= len;
  return { p, nx: -dy, ny: dx }; // perpendicular unit vector
}

function setTickLine(el: SVGLineElement, p: { x: number; y: number }, nx: number, ny: number, len: number): void {
  el.setAttribute('x1', String(p.x - (nx * len) / 2));
  el.setAttribute('y1', String(p.y - (ny * len) / 2));
  el.setAttribute('x2', String(p.x + (nx * len) / 2));
  el.setAttribute('y2', String(p.y + (ny * len) / 2));
}

// Fractions (0..1, exclusive of 0) where subdivision clicks land within one
// beat -- matches the scheduler's own slice-duration math (sliceDurationSeconds
// in scheduler.ts) but expressed geometrically for tick placement. Kept as an
// independent derivation, like PendulumAnimation.tsx's computeBoundaryFractions,
// rather than reading it from the scheduler.
function subdivisionFractions(n: SubdivisionValue, swingOn: boolean): number[] {
  if (n === null || n < 2) return [];
  const useSwing = swingOn && (n === 2 || n === 4);
  if (!useSwing) {
    const out: number[] = [];
    for (let k = 1; k < n; k++) out.push(k / n);
    return out;
  }
  if (n === 2) return [2 / 3]; // long, short (2:1)
  return [1 / 3, 1 / 2, 5 / 6]; // two long-short pairs
}

// Sub=4 always produces exactly 3 ticks; the 1st and 3rd are drawn a little
// shorter than the middle one.
function getTickLength(index: number, subdivision: SubdivisionValue): number {
  if (subdivision === 4 && (index === 0 || index === 2)) return TICK_LENGTH * SHORT_TICK_RATIO;
  return TICK_LENGTH;
}

// The equilateral triangle's base/apex aren't symmetric around CENTER_Y (the
// apex sits closer to it than the base does), so CENTER_Y alone reads as too
// high; its centroid -- which is also the incenter for an equilateral
// triangle -- is the visually-centered point instead.
function countNumY(count: CountValue): number {
  if (count === 3) return CENTER_Y + (SHAPE_R * (3 - Math.sqrt(3))) / 3;
  return CENTER_Y;
}

function showCountNum(el: SVGTextElement | null, count: CountValue, countPosition: number): void {
  if (!el) return;
  el.setAttribute('x', String(CENTER_X));
  el.setAttribute('y', String(countNumY(count)));
  el.textContent = String(countPosition);
  el.classList.add('orbit__count-num--on');
}

function hideCountNum(el: SVGTextElement | null): void {
  if (!el) return;
  el.textContent = '';
  el.classList.remove('orbit__count-num--on');
}

// The beat most recently on-or-before "now" -- mirrors PendulumAnimation.tsx/
// BoxDotsAnimation.tsx's own copies of this helper.
function mostRecentBeat(getScheduler: () => MetronomeScheduler, now: number): ScheduledBeat | null {
  let prev: ScheduledBeat | null = null;
  for (const beat of getScheduler().getRecentBeats()) {
    if (beat.time <= now && (prev === null || beat.time > prev.time)) prev = beat;
  }
  return prev;
}
