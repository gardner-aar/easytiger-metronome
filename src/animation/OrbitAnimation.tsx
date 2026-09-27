import { useEffect, useRef } from 'react';
import { getAudioContext } from '../audio/audioEngine';
import type { CountValue, MetronomeScheduler, SubdivisionValue } from '../audio/scheduler';
import { debug } from '../debug/log';
import { useAnimView, type AnimView } from './animLayout';
import { BeatProgress, CLICK_FLASH_SEC, mostRecentBeat, mostRecentSlice, subdivisionFractions } from './animTiming';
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
// The viewBox follows the frame's shape (animLayout.ts); the shape's size and
// center come from it (orbitGeom).
// ---------------------------------------------------------------------------

// Every shape spans from SHAPE_TOP_Y down to just above the page dots (the
// view's dotsClearance) -- the circle and oval put beat 1 at bottom-center,
// right where the dots sit, and the square's and triangle's bottom edges
// crossed them on short frames. The top margin (and SHAPE_SIDE_X at the
// sides, on a tall narrow frame) leaves room for the cursor dot at the
// corners.
const SHAPE_TOP_Y = 22;
const SHAPE_SIDE_X = 22;

const ELLIPSE_RX_RATIO = 0.45; // Count=2's horizontal radius as a fraction of the shape radius

// Count=Off's circle is sized by rule: its circumference (the cursor's travel
// per click) matches ONE side of the Count=2 oval (one beat), so the cursor
// moves at the same speed as it does there. A full-size circle made it race
// round a big loop between single clicks, and with no downbeat Count=Off
// isn't the same kind of shape as the others anyway. Half the oval's
// perimeter by Ramanujan's approximation, divided by 2*pi; it comes out a bit
// narrower than the oval (~0.84 of its width).
function ellipseHalfPerimeter(a: number, b: number): number {
  return (Math.PI / 2) * (3 * (a + b) - Math.sqrt((3 * a + b) * (a + 3 * b)));
}

// Where and how big the shapes are, for one view. Rebuilt only on resize.
interface OrbitGeom {
  cx: number;
  cy: number;
  // Half the square's side (the prototype's SIZE default was 60); the oval's
  // vertical radius.
  r: number;
  circleR: number;
  // The equilateral triangle (base width 2R) is shorter than the square, so
  // it is shifted up by this much to center it vertically.
  triShift: number;
}

function orbitGeom(view: AnimView): OrbitGeom {
  const bottom = view.h - view.dotsClearance;
  const r = Math.min((bottom - SHAPE_TOP_Y) / 2, view.w / 2 - SHAPE_SIDE_X);
  return {
    cx: view.w / 2,
    cy: (SHAPE_TOP_Y + bottom) / 2,
    r,
    circleR: ellipseHalfPerimeter(r * ELLIPSE_RX_RATIO, r) / (2 * Math.PI),
    triShift: r * (1 - Math.sqrt(3) / 2),
  };
}

const CURSOR_DOT_R = 12; // CURSOR DOT SIZE slider default
const VERTEX_DOT_R = 8; // VERTEX DOT SIZE slider default
// Subdivision marks are small dots on the outline (they were tick lines,
// which read as jagged, and whose angle never sat well on the ellipse and
// circle). Well under VERTEX_DOT_R, so they can't be mistaken for beats.
const SUB_DOT_R = 3.5;
const SHORT_SUB_DOT_RATIO = 0.75; // Sub=4's 1st/3rd dots vs. the middle one
const SUB_DOT_LIT_SCALE = 1.6; // a subdivision dot grows by this much while it flashes
// Segments a full curved edge (half the oval, all of the circle) is drawn
// with for the inked trail.
const TRAIL_CURVE_STEPS = 40;

const CURSOR_FADE_MS = 300; // On Stop, the cursor fades out in place over this long.
// Not a prototype slider -- the old Box-Dots animation's on-device testing
// found <300ms reads as a flash, not a fade (see its halo comments), so the
// vertex click-flash here uses that same figure rather than the prototype's
// untested internal default (150ms).
const FLASH_MS = 300;

// How far a vertex's halo ring extends past the dot, as a fraction of the
// dot's diameter -- the old Box-Dots animation's HALO_PAD_RATIO. The halo used to
// have the dot's own radius, so the dot covered it completely.
const HALO_PAD_RATIO = 0.32;
const VERTEX_HALO_R = VERTEX_DOT_R * (1 + 2 * HALO_PAD_RATIO);

const SVG_NS = 'http://www.w3.org/2000/svg';

type DotEl = SVGCircleElement;

interface Layout {
  vertexCount: number;
  vertexDots: DotEl[];
  vertexHalos: DotEl[];
  // subDots[edge][i]: the i-th subdivision dot on that edge/beat.
  subDots: DotEl[][];
  geom: OrbitGeom;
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
  g: OrbitGeom,
  count: CountValue,
  subdivision: SubdivisionValue,
  swing: boolean,
  shapePath: SVGPathElement,
  vertexGroup: SVGGElement,
  subDotGroup: SVGGElement,
  clearFlashTimeouts: () => void,
): Layout {
  shapePath.setAttribute('d', shapePathD(g, count));

  vertexGroup.innerHTML = '';
  subDotGroup.innerHTML = '';
  clearFlashTimeouts();

  const vertexCount = getVertexCount(count);
  const vertexDots: DotEl[] = [];
  const vertexHalos: DotEl[] = [];
  for (let k = 0; k < vertexCount; k++) {
    const p = vertexPoint(g, count, k);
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

  // Each sits exactly where the cursor will be when that subdivision clicks,
  // and lights as it does (the frame loop's updateSubDots).
  const fractions = subdivisionFractions(subdivision, swing);
  const subDots: DotEl[][] = [];
  for (let e = 0; e < vertexCount; e++) {
    subDots.push([]);
    for (let i = 0; i < fractions.length; i++) {
      const p = cursorXY(g, count, e, fractions[i]);
      const dot = document.createElementNS(SVG_NS, 'circle');
      dot.setAttribute('cx', String(p.x));
      dot.setAttribute('cy', String(p.y));
      dot.setAttribute('r', String(getSubDotRadius(i, subdivision)));
      dot.setAttribute('class', 'orbit__sub-dot');
      subDotGroup.appendChild(dot);
      subDots[e].push(dot);
    }
  }

  return { vertexCount, vertexDots, vertexHalos, subDots, geom: g, count, subdivision, swing };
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
  const [wrapRef, view] = useAnimView<HTMLDivElement>();
  // The rAF loop reads the geometry through this ref (it's keyed only on
  // getScheduler); a new one makes ensureLayoutFor rebuild.
  const geomRef = useRef<OrbitGeom>(orbitGeom(view));
  const shapePathRef = useRef<SVGPathElement | null>(null);
  const vertexGroupRef = useRef<SVGGElement | null>(null);
  const subDotGroupRef = useRef<SVGGElement | null>(null);
  const countNumRef = useRef<SVGTextElement | null>(null);
  const cursorRef = useRef<SVGCircleElement | null>(null);
  const fadeCursorRef = useRef<SVGCircleElement | null>(null);
  const trailRef = useRef<SVGPathElement | null>(null);
  // The subdivision dot currently lit (see updateSubDots), to un-light it.
  const litSubDotRef = useRef<DotEl | null>(null);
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
    const g = geomRef.current;
    if (current && current.geom === g && current.count === targetCount && current.subdivision === targetSubdivision && current.swing === targetSwing) {
      return current;
    }
    const shapePath = shapePathRef.current;
    const vertexGroup = vertexGroupRef.current;
    const subDotGroup = subDotGroupRef.current;
    if (!shapePath || !vertexGroup || !subDotGroup) return null;
    const built = buildLayout(g, targetCount, targetSubdivision, targetSwing, shapePath, vertexGroup, subDotGroup, clearFlashTimeouts);
    layoutRef.current = built;
    return built;
  }

  // Motion state -- refs, not React state, since they're mutated every frame
  // (see CLAUDE.md's animation-sync rule) and must persist across renders.
  const lastBeatTimeRef = useRef<number | null>(null);
  // How far along the current edge the cursor is (animTiming.ts).
  const beatProgressRef = useRef(new BeatProgress());
  const lastCursorXYRef = useRef({ x: 0, y: 0 });
  const wasPlayingRef = useRef(false);

  // Fade-out-on-Stop state -- the cursor freezes in place and fades rather
  // than snapping to a rest position.
  const fadeStartRef = useRef<number | null>(null);
  const fadeXYRef = useRef({ x: 0, y: 0 });

  // While stopped, keep geometry in sync with the live prop selections --
  // matching the Goal's "not running -> changes take effect immediately".
  // While playing, this is a no-op (checked via the ref, not a dependency,
  // so Play/Stop toggling alone doesn't tear this down): the rAF loop below
  // owns geometry then, rebuilding it from whichever beat is actually
  // driving the display so the two can never disagree (see ensureLayoutFor).
  //
  // A resize replaces the geometry; while playing, the loop's next
  // ensureLayoutFor picks it up.
  useEffect(() => {
    geomRef.current = orbitGeom(view);
    if (isPlayingRef.current) return;
    ensureLayoutFor(count, subdivision, swing);
    return () => {
      layoutRef.current = null;
      clearFlashTimeouts();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, count, subdivision, swing]);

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

    // Light the subdivision dot the cursor just crossed, for CLICK_FLASH_SEC
    // after its click (audio clock), a little larger -- like the vertex dots
    // flash on the beat. null clears it.
    function updateSubDots(layout: Layout | null, edgeIndex: number, beatTime: number, now: number) {
      let next: DotEl | null = null;
      if (layout) {
        const slice = mostRecentSlice(getScheduler, now);
        if (slice && slice.subIndex > 0 && slice.time >= beatTime && now - slice.time < CLICK_FLASH_SEC) {
          next = layout.subDots[edgeIndex]?.[slice.subIndex - 1] ?? null;
        }
      }
      const prev = litSubDotRef.current;
      if (prev === next) return;
      if (prev) {
        prev.classList.remove('orbit__sub-dot--lit');
        prev.setAttribute('r', prev.dataset.r ?? prev.getAttribute('r') ?? '0');
      }
      if (next) {
        next.dataset.r = next.getAttribute('r') ?? '0';
        next.classList.add('orbit__sub-dot--lit');
        next.setAttribute('r', String(Number(next.dataset.r) * SUB_DOT_LIT_SCALE));
      }
      litSubDotRef.current = next;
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
        fadeCursorRef.current?.classList.toggle(
          'orbit__cursor--downbeat',
          cursorEl?.classList.contains('orbit__cursor--downbeat') ?? false,
        );
        fadeStartRef.current = performance.now();
        lastBeatTimeRef.current = null;
        setCursorHidden(cursorEl);
        hideCountNum(countNumRef.current);
        updateSubDots(null, 0, 0, 0);
        // The trail stays where it was and fades out with the cursor ghost.
      }

      const now = getAudioContext().currentTime;

      if (!playing) {
        setCursorHidden(cursorEl);
      } else {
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
          updateSubDots(null, 0, 0, 0);
          trailRef.current?.setAttribute('d', '');
        } else {
          // beatNumber is already a correct, reset-aware 0-indexed position
          // (the scheduler applies the Count-change transition rules itself
          // -- see scheduler.ts's advanceBeat) -- the modulo here is just
          // defensive, as the old Box-Dots animation did.
          const edgeIndex = beat.beatNumber % layout.vertexCount;

          if (lastBeatTimeRef.current !== beat.time) {
            lastBeatTimeRef.current = beat.time;
            flashVertex(layout, edgeIndex);
            // The cursor travels beat 1's edge in the downbeat color.
            cursorEl?.classList.toggle('orbit__cursor--downbeat', beat.countPosition === 1);
            if (beat.count !== null) {
              showCountNum(countNumRef.current, layout.geom, beat.count, beat.countPosition ?? edgeIndex + 1);
            } else {
              hideCountNum(countNumRef.current);
            }
          }

          const frac = beatProgressRef.current.update(getScheduler, now, beat.time, true);
          const p = cursorXY(layout.geom, beat.count, edgeIndex, frac);
          setCursorVisible(cursorEl, p.x, p.y);
          updateSubDots(layout, edgeIndex, beat.time, now);
          const trail = trailRef.current;
          if (trail) {
            trail.setAttribute('d', trailPathD(layout.geom, beat.count, edgeIndex, frac));
            trail.style.opacity = '';
            trail.classList.toggle('orbit__trail--downbeat', beat.countPosition === 1);
          }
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
          if (trailRef.current) trailRef.current.style.opacity = String(1 - age / CURSOR_FADE_MS);
        } else {
          fadeStartRef.current = null;
          fadeEl.style.opacity = '0';
          trailRef.current?.setAttribute('d', '');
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
    <div className="orbit" ref={wrapRef}>
      <svg viewBox={`0 0 ${view.w} ${view.h}`} className="orbit__svg" preserveAspectRatio="xMidYMid meet">
        <path ref={shapePathRef} className="orbit__shape" />
        <path ref={trailRef} className="orbit__trail" />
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

function getEllipseRadii(g: OrbitGeom, count: 2 | null): { rx: number; ry: number } {
  if (count === null) return { rx: g.circleR, ry: g.circleR };
  return { rx: g.r * ELLIPSE_RX_RATIO, ry: g.r };
}

// The oval starts at bottom-CENTER (angle 0): beat 1 sits at the bottom, like
// a conductor's downbeat, and Count=2's beat 2 at the top. Increasing angle
// moves right first -- counterclockwise on screen, the same way round as the
// polygons (bottom-left -> bottom-right -> up). Count=Off's circle has no
// downbeat, so its one click point sits at the TOP instead (ellipseStart),
// where it's easier to track; from there it runs left, still counterclockwise.
function ellipseStart(count: 2 | null): number {
  return count === null ? Math.PI : 0;
}
function ellipsePoint(g: OrbitGeom, rx: number, ry: number, angle: number): { x: number; y: number } {
  return { x: g.cx + rx * Math.sin(angle), y: g.cy + ry * Math.cos(angle) };
}

function getPolygonVertices(g: OrbitGeom, count: 3 | 4): { x: number; y: number }[] {
  const cx = g.cx;
  const R = g.r;
  if (count === 3) {
    const cy = g.cy - g.triShift;
    const apexY = cy + R - R * Math.sqrt(3); // equilateral, base width 2R
    return [
      { x: cx - R, y: cy + R },
      { x: cx + R, y: cy + R },
      { x: cx, y: apexY },
    ];
  }
  const cy = g.cy;
  return [
    { x: cx - R, y: cy + R },
    { x: cx + R, y: cy + R },
    { x: cx + R, y: cy - R },
    { x: cx - R, y: cy - R },
  ];
}

function vertexPoint(g: OrbitGeom, count: CountValue, index: number): { x: number; y: number } {
  if (count === null || count === 2) {
    const { rx, ry } = getEllipseRadii(g, count);
    const nSlots = count === null ? 1 : 2;
    const angle = index * ((2 * Math.PI) / nSlots);
    return ellipsePoint(g, rx, ry, ellipseStart(count) + angle);
  }
  return getPolygonVertices(g, count)[index];
}

// Where the cursor sits at `frac` (0..1) through edge/slot `edgeIndex`.
function cursorXY(g: OrbitGeom, count: CountValue, edgeIndex: number, frac: number): { x: number; y: number } {
  if (count === null || count === 2) {
    const { rx, ry } = getEllipseRadii(g, count);
    const nSlots = count === null ? 1 : 2;
    const slotAngle = (2 * Math.PI) / nSlots;
    return ellipsePoint(g, rx, ry, ellipseStart(count) + (edgeIndex + frac) * slotAngle);
  }
  const v = getPolygonVertices(g, count);
  const n = v.length;
  const p1 = v[edgeIndex % n];
  const p2 = v[(edgeIndex + 1) % n];
  return { x: p1.x + (p2.x - p1.x) * frac, y: p1.y + (p2.y - p1.y) * frac };
}

// The inked trail: the current beat's edge from its vertex to the cursor.
// Sampled along cursorXY, so it follows the curve of the oval and circle; a
// polygon edge is straight, so two points do.
function trailPathD(g: OrbitGeom, count: CountValue, edgeIndex: number, frac: number): string {
  const steps = count === null || count === 2 ? Math.max(1, Math.ceil(TRAIL_CURVE_STEPS * frac)) : 1;
  const points: string[] = [];
  for (let k = 0; k <= steps; k++) {
    const p = cursorXY(g, count, edgeIndex, (frac * k) / steps);
    points.push(`${p.x} ${p.y}`);
  }
  return `M ${points.join(' L ')}`;
}

function shapePathD(g: OrbitGeom, count: CountValue): string {
  if (count === null || count === 2) {
    const { rx, ry } = getEllipseRadii(g, count);
    const left = { x: g.cx - rx, y: g.cy };
    const right = { x: g.cx + rx, y: g.cy };
    return (
      `M ${left.x} ${left.y} ` +
      `A ${rx} ${ry} 0 0 1 ${right.x} ${right.y} ` +
      `A ${rx} ${ry} 0 0 1 ${left.x} ${left.y} Z`
    );
  }
  const v = getPolygonVertices(g, count);
  return `M ${v[0].x} ${v[0].y} ` + v.slice(1).map((p) => `L ${p.x} ${p.y}`).join(' ') + ' Z';
}

// Sub=4 always produces exactly 3 dots; the 1st and 3rd are drawn a little
// smaller than the middle one (the "and").
function getSubDotRadius(index: number, subdivision: SubdivisionValue): number {
  if (subdivision === 4 && (index === 0 || index === 2)) return SUB_DOT_R * SHORT_SUB_DOT_RATIO;
  return SUB_DOT_R;
}

// The equilateral triangle's base/apex aren't symmetric around the shapes'
// center (the apex sits closer to it than the base does), so the center alone
// reads as too high; its centroid -- which is also the incenter for an
// equilateral triangle -- is the visually-centered point instead.
function countNumY(g: OrbitGeom, count: CountValue): number {
  if (count === 3) return g.cy - g.triShift + (g.r * (3 - Math.sqrt(3))) / 3;
  return g.cy;
}

function showCountNum(el: SVGTextElement | null, g: OrbitGeom, count: CountValue, countPosition: number): void {
  if (!el) return;
  el.setAttribute('x', String(g.cx));
  el.setAttribute('y', String(countNumY(g, count)));
  el.textContent = String(countPosition);
  el.classList.add('anim-count-num--on');
  el.classList.toggle('anim-count-num--downbeat', countPosition === 1);
}

function hideCountNum(el: SVGTextElement | null): void {
  if (!el) return;
  el.textContent = '';
  el.classList.remove('anim-count-num--on');
}
