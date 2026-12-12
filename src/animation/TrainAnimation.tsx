import { useEffect, useRef } from 'react';
import { getAudioContext } from '../audio/audioEngine';
import type { CountValue, MetronomeScheduler, SubdivisionValue } from '../audio/scheduler';
import { debug } from '../debug/log';
import { BeatProgress, mostRecentBeat, mostRecentSlice, subdivisionFractions, takeSkipStopTransition } from './animTiming';
import { CornerCount } from './CornerCount';
import './TrainAnimation.css';

// How often (ms) the rAF loop's own liveness heartbeat logs, at most -- see
// PendulumAnimation.tsx for why these loops have one.
const HEARTBEAT_INTERVAL_MS = 1000;

// ---------------------------------------------------------------------------
// Model Train (2026-12-11, from the prototype docs/animations/holiday_train.html).
// A model train circles a tree, seen isometrically. The track's shape follows
// the Count: a circle with Count off, an oval for 2, a rounded triangle for 3,
// a rounded square for 4 -- one station per beat, on the sides. Each
// subdivision click has a level crossing between stations, at its fraction of
// the way (so Swing's long-short shows in the spacing). The engine reaches
// each station or crossing exactly as its click sounds: it runs at an even
// speed through each beat (BeatProgress, CLAUDE.md's animation-sync rules), a
// station-to-station run per beat. The station or crossing it reaches lights
// (the downbeat's station in the downbeat color), and the star on the tree
// flashes on beat 1.
//
// The prototype's options were settled 2026-12-11 and locked here: Style =
// Subdivision crossings, View = Isometric, Direction = counter-clockwise,
// Stations at = sides, Extras (snow, smoke, tree lights, ripple) all off,
// Train cars = 4, Rotate view = 30, Train width = 1. Its own sounds are not
// used: the app's click plays.
//
// Drawn on a canvas, in world units (the track's plane, z up), projected each
// frame. Colors are only the --anim-* tokens, read from hidden probe elements
// (so the animation area's Color and Light/Dark apply) and shaded for the
// sides of the boxes. The ground and track, and the tree, are cached to
// offscreen canvases; only the stations, the train and the star are redrawn
// per frame. The count number is CornerCount's (2026-12-12); the stations and
// crossings show the beats and clicks.
// ---------------------------------------------------------------------------

// Locked view: isometric (45 degrees) plus Rotate view 30, the plane squashed
// vertically to 0.58.
const VIEW_ANGLE = ((45 + 30) * Math.PI) / 180;
const VC = Math.cos(VIEW_ANGLE);
const VS = Math.sin(VIEW_ANGLE);
const Y_SQUASH = 0.58;
// Counter-clockwise.
const DIR = -1;
const TRAIN_CARS = 4;
const CAR_LEN = 30;
const CAR_PITCH = 35;
const TRAIN_HALF_WIDTH = 9;
// How long a station or crossing stays lit after its click (or until the next
// click lights another).
const GLOW_SEC = 0.22;
// The star's downbeat flash.
const STAR_FLASH_SEC = 0.25;
const TREE_TOP = 112;
// A Stop coasts the train on to station 1, easing out from its running speed,
// in at least/most this long.
const STOP_MIN_SEC = 0.3;
const STOP_MAX_SEC = 1.5;

type Pt = [number, number];
type RGB = [number, number, number];
type TrackCount = 0 | 2 | 3 | 4;

// ---- Track shapes: a rounded polygon around the tree ----

interface Track {
  pts: Pt[];
  cum: number[]; // distance along the track to each point
  P: number; // its length
  s0: number; // where station 1 is
}

function buildTrack(n: TrackCount): Track {
  const ring = (k: number, R: number, start: number): Pt[] =>
    Array.from({ length: k }, (_, i) => {
      const a = start + (i * 2 * Math.PI) / k;
      return [Math.cos(a) * R, Math.sin(a) * R];
    });
  const core: Pt[] = n === 0 ? [[0, 0]] : n === 2 ? [[75, 0], [-75, 0]] : n === 3 ? ring(3, 132, -Math.PI / 2) : ring(4, 125, Math.PI / 4);
  const r = { 0: 78, 2: 82, 3: 55, 4: 48 }[n];
  const K = core.length;
  // Outward normal angle of each edge.
  const normal = (i: number) => {
    const a = core[i];
    const b = core[(i + 1) % K];
    return Math.atan2(b[1] - a[1], b[0] - a[0]) - Math.PI / 2;
  };
  const pts: Pt[] = [];
  for (let i = 0; i < K; i++) {
    const a0 = K > 1 ? normal((i + K - 1) % K) : 0;
    let a1 = K > 1 ? normal(i) : 2 * Math.PI;
    while (a1 <= a0) a1 += 2 * Math.PI;
    for (let j = 0; j <= 48; j++) {
      const a = a0 + ((a1 - a0) * j) / 48;
      pts.push([core[i][0] + Math.cos(a) * r, core[i][1] + Math.sin(a) * r]);
    }
  }
  // Close the loop, filling in the straight runs.
  const dense: Pt[] = [];
  pts.forEach((p, i) => {
    const q = pts[(i + 1) % pts.length];
    const d = Math.hypot(q[0] - p[0], q[1] - p[1]);
    const steps = Math.max(1, Math.ceil(d / 4));
    if (d > 0.01) for (let j = 0; j < steps; j++) dense.push([p[0] + ((q[0] - p[0]) * j) / steps, p[1] + ((q[1] - p[1]) * j) / steps]);
  });
  const cum = [0];
  dense.forEach((p, i) => {
    const q = dense[(i + 1) % dense.length];
    cum.push(cum[i] + Math.hypot(q[0] - p[0], q[1] - p[1]));
  });
  // Station 1 on the near side, centered.
  let s0 = 0;
  let best = -Infinity;
  dense.forEach((p, i) => {
    const v = p[1] - Math.abs(p[0]) * 0.001;
    if (v > best) {
      best = v;
      s0 = cum[i];
    }
  });
  return { pts: dense, cum, P: cum[dense.length], s0 };
}

const TRACKS: Record<TrackCount, Track> = { 0: buildTrack(0), 2: buildTrack(2), 3: buildTrack(3), 4: buildTrack(4) };

// Position and unit direction at distance s along a track.
function at(t: Track, s: number) {
  s = ((s % t.P) + t.P) % t.P;
  let lo = 0;
  let hi = t.pts.length;
  while (hi - lo > 1) {
    const m = (lo + hi) >> 1;
    if (t.cum[m] <= s) lo = m;
    else hi = m;
  }
  const a = t.pts[lo];
  const b = t.pts[(lo + 1) % t.pts.length];
  const L = t.cum[lo + 1] - t.cum[lo] || 1;
  const u = (s - t.cum[lo]) / L;
  return { x: a[0] + (b[0] - a[0]) * u, y: a[1] + (b[1] - a[1]) * u, tx: (b[0] - a[0]) / L, ty: (b[1] - a[1]) / L };
}

// One scale for every Count, so the track visibly grows with it: the largest
// projected extent of any track.
const EXTENT = (() => {
  let mx = 0;
  let my = 0;
  for (const t of Object.values(TRACKS)) {
    for (const [x, y] of t.pts) {
      mx = Math.max(mx, Math.abs(x * VC - y * VS));
      my = Math.max(my, Math.abs((x * VS + y * VC) * Y_SQUASH));
    }
  }
  return { mx, my };
})();

const depth = (x: number, y: number) => x * VS + y * VC;

// ---- Colors ----

const TOKENS = {
  fill: '--anim-fill',
  line: '--anim-line',
  faint: '--anim-line-faint',
  mark: '--anim-mark',
  marker: '--anim-marker',
  on: '--anim-on',
  onSoft: '--anim-on-soft',
  down: '--anim-downbeat',
  downSoft: '--anim-downbeat-soft',
} as const;
type ColorName = keyof typeof TOKENS;
type Palette = Record<ColorName, RGB>;
const COLOR_NAMES = Object.keys(TOKENS) as ColorName[];

// A computed `color`: "rgb(r, g, b)" / "rgba(...)", or "color(srgb r g b)"
// (how browsers report a color-mix() result).
function parseColor(s: string): RGB {
  const n = (s.match(/-?\d*\.?\d+(e-?\d+)?/g) ?? []).map(Number);
  if (n.length < 3) return [128, 128, 128];
  if (s.startsWith('color(')) return [n[0] * 255, n[1] * 255, n[2] * 255];
  return [n[0], n[1], n[2]];
}

function css(c: RGB, f = 1): string {
  const ch = (v: number) => Math.max(0, Math.min(255, Math.round(v * f)));
  return `rgb(${ch(c[0])},${ch(c[1])},${ch(c[2])})`;
}

// ---- Drawing ----

class Painter {
  cx: CanvasRenderingContext2D;
  col: Palette;
  k = 1;
  ox = 0;
  oy = 0;

  // The stations' walls: the face tint, which in Dark is nearly the page's
  // own dark and vanished (2026-12-11), so there it's lifted halfway to the
  // marker ink.
  wall: RGB;

  constructor(cx: CanvasRenderingContext2D, col: Palette) {
    this.cx = cx;
    this.col = col;
    const [r, g, b] = col.fill;
    const dark = 0.2126 * r + 0.7152 * g + 0.0722 * b < 128;
    this.wall = dark ? (col.fill.map((v, i) => v + (col.marker[i] - v) * 0.5) as RGB) : col.fill;
  }

  fit(w: number, h: number) {
    this.k = Math.max(0.05, Math.min((w / 2 - 6) / (EXTENT.mx + 44), (h / 2 - 22) / (EXTENT.my + 30)));
    this.ox = w / 2;
    this.oy = h / 2 + 14;
  }

  pr(x: number, y: number, z = 0): Pt {
    return [this.ox + (x * VC - y * VS) * this.k, this.oy + ((x * VS + y * VC) * Y_SQUASH - z) * this.k];
  }

  poly(points: Pt[], fill: string) {
    const cx = this.cx;
    cx.beginPath();
    points.forEach((p, i) => (i ? cx.lineTo(p[0], p[1]) : cx.moveTo(p[0], p[1])));
    cx.closePath();
    cx.fillStyle = fill;
    cx.fill();
    // A hairline of the same color hides the seams between faces.
    cx.strokeStyle = fill;
    cx.lineWidth = 0.7;
    cx.stroke();
  }

  disc(p: Pt, r: number, fill: string) {
    const cx = this.cx;
    cx.fillStyle = fill;
    cx.beginPath();
    cx.arc(p[0], p[1], r, 0, 2 * Math.PI);
    cx.fill();
  }

  // A box centered on (x, y), facing (tx, ty), half length hl, half width hw,
  // from z0 up to z1: its sides back to front, then its top.
  box(x: number, y: number, tx: number, ty: number, hl: number, hw: number, z0: number, z1: number, color: RGB) {
    const nx = -ty;
    const ny = tx;
    const c: Pt[] = [[1, 1], [1, -1], [-1, -1], [-1, 1]].map(([a, b]) => [x + tx * hl * a + nx * hw * b, y + ty * hl * a + ny * hw * b]);
    const sides = c.map((p, i) => ({ p, q: c[(i + 1) % 4], i, d: depth(p[0] + c[(i + 1) % 4][0], p[1] + c[(i + 1) % 4][1]) }));
    sides.sort((a, b) => a.d - b.d);
    for (const { p, q, i } of sides) {
      this.poly([this.pr(p[0], p[1], z0), this.pr(q[0], q[1], z0), this.pr(q[0], q[1], z1), this.pr(p[0], p[1], z1)], css(color, i % 2 ? 0.62 : 0.76));
    }
    this.poly(c.map((p) => this.pr(p[0], p[1], z1)), css(color));
  }

  ground() {
    this.poly(Array.from({ length: 48 }, (_, i) => this.pr(Math.cos((i / 48) * 2 * Math.PI) * 62, Math.sin((i / 48) * 2 * Math.PI) * 62)), css(this.col.fill));
  }

  track(t: Track) {
    const cx = this.cx;
    cx.lineCap = 'butt';
    cx.strokeStyle = css(this.col.faint);
    cx.lineWidth = 4 * this.k;
    cx.beginPath();
    for (let s = 0; s < t.P; s += 11) {
      const a = at(t, s);
      cx.moveTo(...this.pr(a.x - a.ty * 11, a.y + a.tx * 11));
      cx.lineTo(...this.pr(a.x + a.ty * 11, a.y - a.tx * 11));
    }
    cx.stroke();
    cx.strokeStyle = css(this.col.line);
    cx.lineWidth = 1.8;
    for (const off of [-6, 6]) {
      cx.beginPath();
      for (let s = 0; s <= t.P; s += 4) {
        const a = at(t, s);
        const p = this.pr(a.x - a.ty * off, a.y + a.tx * off);
        if (s) cx.lineTo(...p);
        else cx.moveTo(...p);
      }
      cx.closePath();
      cx.stroke();
    }
  }

  // Everything of the tree but its star.
  tree() {
    const col = this.col;
    const layers: [number, number, number][] = [[50, 10, 42], [40, 32, 40], [30, 54, 36], [20, 74, 32]];
    this.poly(Array.from({ length: 12 }, (_, i) => this.pr(Math.cos((i / 12) * 2 * Math.PI) * 8, Math.sin((i / 12) * 2 * Math.PI) * 8, 0)), css(col.line));
    this.box(0, 0, 1, 0, 6, 6, 0, 12, col.line);
    layers.forEach(([r, z, h], l) => {
      const ring: Pt[] = Array.from({ length: 24 }, (_, i) => {
        const a = (i / 24) * 2 * Math.PI + l * 0.2;
        const rr = i % 2 ? r * 0.78 : r;
        return [Math.cos(a) * rr, Math.sin(a) * rr];
      });
      ring
        .map((p, i) => ({ p, q: ring[(i + 1) % 24], i }))
        .sort((a, b) => depth(a.p[0] + a.q[0], a.p[1] + a.q[1]) - depth(b.p[0] + b.q[0], b.p[1] + b.q[1]))
        .forEach(({ p, q, i }) =>
          this.poly([this.pr(p[0], p[1], z), this.pr(q[0], q[1], z), this.pr(0, 0, z + h)], css(col.mark, (i % 2 ? 0.8 : 1) * (1 + l * 0.1))));
      // Lights (steady: the prototype's chasing Tree Lights are off).
      for (let j = 0; j < 7 - l; j++) {
        const a = (j / (7 - l)) * 2 * Math.PI + l * 0.9;
        this.disc(this.pr(Math.cos(a) * r * 0.7, Math.sin(a) * r * 0.7, z + h * 0.3), 2.4, css([col.down, col.on, col.onSoft][(j + l) % 3]));
      }
    });
  }

  star(flash: boolean) {
    const cx = this.cx;
    const top = this.pr(0, 0, TREE_TOP);
    const R = flash ? 15 : 9;
    const color = css(flash ? this.col.down : this.col.on);
    if (flash) {
      cx.shadowColor = color;
      cx.shadowBlur = 22;
    }
    this.poly(Array.from({ length: 10 }, (_, i) => {
      const a = (i * Math.PI) / 5 - Math.PI / 2;
      const r = i % 2 ? R * 0.45 : R;
      return [top[0] + Math.cos(a) * r, top[1] + Math.sin(a) * r] as Pt;
    }), color);
    cx.shadowBlur = 0;
  }

  // A station (a beat) or a crossing (a subdivision click), just outside the
  // track at distance s.
  marker(t: Track, s: number, crossing: boolean, down: boolean, glow: RGB | null) {
    const cx = this.cx;
    const col = this.col;
    const a = at(t, s);
    let nx = a.ty;
    let ny = -a.tx;
    if (nx * a.x + ny * a.y < 0) {
      nx = -nx;
      ny = -ny;
    }
    const x = a.x + nx * 28;
    const y = a.y + ny * 28;
    if (glow) {
      cx.shadowColor = css(glow);
      cx.shadowBlur = 14;
    }
    if (crossing) {
      this.box(x, y, 1, 0, 2, 2, 0, 24, col.line);
      const q = this.pr(x, y, 26);
      const r = 6;
      cx.strokeStyle = css(glow ?? col.line);
      cx.lineWidth = 3;
      cx.beginPath();
      cx.moveTo(q[0] - r, q[1] - r);
      cx.lineTo(q[0] + r, q[1] + r);
      cx.moveTo(q[0] + r, q[1] - r);
      cx.lineTo(q[0] - r, q[1] + r);
      cx.stroke();
      for (const d of [-6, 6]) this.disc([q[0] + d, q[1] + r + 2], glow ? 4.5 : 3, css(glow ?? col.faint));
    } else {
      this.box(x, y, a.tx, a.ty, 17, 9, 0, 15, glow ?? this.wall);
      this.box(x, y, a.tx, a.ty, 20, 12, 15, 19, glow ?? (down ? col.downSoft : col.mark));
    }
    cx.shadowBlur = 0;
    if (down) this.disc(this.pr(x, y, 42), 3.5, css(col.down));
  }

  // The train's slices (each ~9 units of a car), to depth-sort with
  // everything else. headS is the engine's nose, as distance run from station 1.
  trainSlices(t: Track, headS: number, out: Item[]) {
    const col = this.col;
    for (let i = 0; i < TRAIN_CARS; i++) {
      const kind = i === 0 ? 'engine' : i === TRAIN_CARS - 1 ? 'caboose' : 'car';
      const front = headS - i * CAR_PITCH;
      const count = Math.ceil(CAR_LEN / 9);
      const step = CAR_LEN / count;
      const hw = TRAIN_HALF_WIDTH;
      const color = kind === 'engine' ? col.marker : kind === 'car' && i % 2 === 0 ? col.mark.map((v) => v * 0.8) as RGB : col.mark;
      for (let j = 0; j < count; j++) {
        // j = 0 is the nose.
        const a = at(t, t.s0 + DIR * (front - (j + 0.5) * step));
        const tx = a.tx * DIR;
        const ty = a.ty * DIR;
        const hl = step / 2 + 0.6;
        out.push({
          d: depth(a.x, a.y),
          draw: () => {
            this.box(a.x, a.y, tx, ty, hl, hw * 0.62, 1, 5, col.line);
            const engine = kind === 'engine';
            const cab = engine && (j + 1) * step > CAR_LEN - 18;
            this.box(a.x, a.y, tx, ty, hl, engine && !cab ? hw * 0.8 : hw, 5, cab ? 23 : engine ? 15 : 16, color);
            if (engine && j === 0) {
              this.box(a.x, a.y, tx, ty, 4, 4, 15, 27, col.line);
              this.disc(this.pr(a.x + tx * hl, a.y + ty * hl, 10), 2.6, css(col.on));
            }
            if (cab) this.box(a.x, a.y, tx, ty, hl, hw * 1.08, 23, 26, col.mark);
            if (kind === 'caboose' && j === Math.floor(count / 2)) this.box(a.x, a.y, tx, ty, Math.min(9, CAR_LEN / 4), hw * 0.7, 16, 24, col.marker);
            if (kind === 'car' && j > 0 && j < count - 1 && j % 2) {
              this.box(a.x, a.y, tx, ty, 3.5, hw * 0.6, 16, 21, [col.down, col.on, col.fill][(i + j) % 3]);
            }
          },
        });
      }
    }
  }
}

interface Item {
  d: number;
  draw: () => void;
}

// ---- Component ----

interface TrainAnimationProps {
  isPlaying: boolean;
  getScheduler: () => MetronomeScheduler;
  // The gated pattern (MainScreen), for the track while stopped. While
  // playing, each sounded beat's own Count/Sub/Swing is used instead.
  count: CountValue;
  subdivision: SubdivisionValue;
  swing: boolean;
}

export function TrainAnimation({ isPlaying, getScheduler, count, subdivision, swing }: TrainAnimationProps) {
  const wrapRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const probesRef = useRef<HTMLDivElement | null>(null);
  const live = useRef({ isPlaying, count, subdivision, swing });
  useEffect(() => {
    live.current = { isPlaying, count, subdivision, swing };
  });

  useEffect(() => {
    const wrap = wrapRef.current;
    const canvas = canvasRef.current;
    const probes = probesRef.current;
    const cx = canvas?.getContext('2d');
    if (!wrap || !canvas || !probes || !cx) return;

    const probeEls = COLOR_NAMES.map((name) => probes.querySelector<HTMLElement>(`[data-token="${name}"]`));
    const readPalette = () => {
      const raw = probeEls.map((el) => (el ? getComputedStyle(el).color : ''));
      const pal = {} as Palette;
      COLOR_NAMES.forEach((name, i) => (pal[name] = parseColor(raw[i])));
      return { key: raw.join('|'), pal };
    };

    let { key: paletteKey, pal } = readPalette();
    let paletteReadAt = performance.now();
    let W = 0;
    let H = 0;
    let dpr = 1;
    const sceneCanvas = document.createElement('canvas');
    const treeCanvas = document.createElement('canvas');
    // What the cached scene (ground + track) was drawn for; the tree's cache
    // only depends on size and colors.
    let sceneKey = '';
    let treeKey = '';

    const resize = () => {
      W = wrap.clientWidth;
      H = wrap.clientHeight;
      dpr = window.devicePixelRatio || 1;
      canvas.width = Math.max(1, Math.round(W * dpr));
      canvas.height = Math.max(1, Math.round(H * dpr));
      sceneKey = treeKey = '';
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

    const cached = (target: HTMLCanvasElement, draw: (p: Painter) => void) => {
      target.width = canvas.width;
      target.height = canvas.height;
      const c = target.getContext('2d');
      if (!c) return;
      c.setTransform(dpr, 0, 0, dpr, 0, 0);
      const p = new Painter(c, pal);
      p.fit(W, H);
      draw(p);
    };

    const progress = new BeatProgress();
    // The engine's distance run from station 1, and the track it's on.
    let headS = 0;
    let trackN: TrackCount = 0;
    let speed = 0; // distance per second while running
    let wasPlaying = false;
    let coast: { from: number; to: number; start: number; dur: number } | null = null;
    let rafId = 0;
    let lastHeartbeatAt = 0;

    function frame() {
      rafId = requestAnimationFrame(frame);
      const nowMs = performance.now();
      if (nowMs - lastHeartbeatAt >= HEARTBEAT_INTERVAL_MS) {
        lastHeartbeatAt = nowMs;
        debug('[train] frame loop alive, playing=', live.current.isPlaying);
      }
      if (W <= 0 || H <= 0) return;
      // The animation Color or Light/Dark may change at any time.
      if (nowMs - paletteReadAt > 500) {
        paletteReadAt = nowMs;
        const next = readPalette();
        if (next.key !== paletteKey) {
          paletteKey = next.key;
          pal = next.pal;
          sceneKey = treeKey = '';
        }
      }

      const now = getAudioContext().currentTime;
      const { isPlaying: playing, count: cnt, subdivision: sub, swing: sw } = live.current;
      let fr = [0, ...subdivisionFractions(sub, sw)];
      let glow: { station: number; i: number; color: RGB } | null = null;
      let starFlash = false;

      if (playing) {
        coast = null;
        trackN = cnt ?? 0;
        headS = 0;
        const beat = mostRecentBeat(getScheduler, now);
        if (beat) {
          trackN = beat.count ?? 0;
          fr = [0, ...subdivisionFractions(beat.subdivision, beat.swing)];
          const D = TRACKS[trackN].P / Math.max(1, trackN);
          const inBar = beat.count !== null ? (beat.countPosition ?? 1) - 1 : 0;
          const p = progress.update(getScheduler, now, beat.time, true);
          headS = (inBar + p) * D;
          speed = D / Math.max(0.05, getScheduler().getNextBeatTime(now) - beat.time);
          const slice = mostRecentSlice(getScheduler, now);
          const inBeat = slice !== null && slice.time >= beat.time;
          const i = inBeat ? slice.subIndex : 0;
          const age = now - (inBeat ? slice.time : beat.time);
          const isDown = beat.count !== null && inBar === 0;
          if (age < GLOW_SEC) glow = { station: inBar, i, color: isDown && i === 0 ? pal.down : pal.on };
          starFlash = isDown && now - beat.time < STAR_FLASH_SEC;
        }
      } else {
        if (wasPlaying) {
          progress.reset();
          const P = TRACKS[trackN].P;
          const left = headS > 0.5 ? P - headS : 0;
          // A Stop made off screen settles at once (animTiming.ts).
          if (takeSkipStopTransition() || left <= 0 || speed <= 0) {
            headS = 0;
          } else {
            // Ease out from the running speed: (1 - (1 - t)^2) starts at 2x
            // the average, so the duration is 2 * distance / speed.
            const dur = Math.min(STOP_MAX_SEC, Math.max(STOP_MIN_SEC, (2 * left) / speed));
            coast = { from: headS, to: P, start: now, dur };
          }
        }
        if (coast) {
          const t = Math.min(1, (now - coast.start) / coast.dur);
          headS = coast.from + (coast.to - coast.from) * (1 - (1 - t) * (1 - t));
          if (t >= 1) {
            coast = null;
            headS = 0;
          }
        } else {
          headS = 0;
          trackN = cnt ?? 0;
        }
      }
      wasPlaying = playing;

      const track = TRACKS[trackN];
      const K = Math.max(1, trackN);
      const D = track.P / K;

      const nextSceneKey = `${W}x${H}@${dpr}:${trackN}:${paletteKey}`;
      if (sceneKey !== nextSceneKey) {
        sceneKey = nextSceneKey;
        cached(sceneCanvas, (p) => {
          p.ground();
          p.track(track);
        });
      }
      const nextTreeKey = `${W}x${H}@${dpr}:${paletteKey}`;
      if (treeKey !== nextTreeKey) {
        treeKey = nextTreeKey;
        cached(treeCanvas, (p) => p.tree());
      }

      cx!.setTransform(1, 0, 0, 1, 0, 0);
      cx!.clearRect(0, 0, canvas!.width, canvas!.height);
      cx!.drawImage(sceneCanvas, 0, 0);
      cx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      const painter = new Painter(cx!, pal);
      painter.fit(W, H);

      const items: Item[] = [
        {
          d: 0,
          draw: () => {
            cx!.save();
            cx!.setTransform(1, 0, 0, 1, 0, 0);
            cx!.drawImage(treeCanvas, 0, 0);
            cx!.restore();
            painter.star(starFlash);
          },
        },
      ];
      for (let j = 0; j < K; j++) {
        fr.forEach((f, i) => {
          const s = track.s0 + DIR * (j + f) * D;
          const a = at(track, s);
          const lit = glow && glow.station === j && glow.i === i ? glow.color : null;
          const down = trackN > 0 && j === 0 && i === 0;
          // A little in front of what's at the same depth, as in the prototype.
          items.push({ d: depth(a.x, a.y) * 1.04, draw: () => painter.marker(track, s, i > 0, down, lit) });
        });
      }
      painter.trainSlices(track, headS, items);
      items.sort((a, b) => a.d - b.d);
      for (const item of items) item.draw();
    }

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [getScheduler]);

  return (
    <div className="train" ref={wrapRef}>
      <canvas ref={canvasRef} className="train__canvas" aria-hidden="true" />
      {/* Hidden probes: each one's computed color is a token, resolved for
          the animation area's Color and Light/Dark. */}
      <div ref={probesRef} className="train__probes" aria-hidden="true">
        {COLOR_NAMES.map((name) => (
          <span key={name} data-token={name} style={{ color: `var(${TOKENS[name]})` }} />
        ))}
      </div>
      <CornerCount isPlaying={isPlaying} getScheduler={getScheduler} />
    </div>
  );
}
