import { useEffect, useRef } from 'react';
import { getAudioContext } from '../audio/audioEngine';
import type { CountValue, MetronomeScheduler, ScheduledBeat, SubdivisionValue } from '../audio/scheduler';
import { debug } from '../debug/log';
import { subdivisionFractions, takeSkipStopTransition } from './animTiming';
import './GridAnimation.css';

// How often (ms) the rAF loop's own liveness heartbeat logs, at most -- see
// PendulumAnimation.tsx for why these loops have one.
const HEARTBEAT_INTERVAL_MS = 1000;

// ---------------------------------------------------------------------------
// Grid (2026-12-14, replacing Bounce; from the prototype
// docs/animations/Pad grid count lights.html). A square board of 12 x 12
// glowing pads, like a MIDI launch pad. The beats split it into rows (top to
// bottom) and the subdivision clicks into columns (left to right; with Swing
// the columns are as wide as their share of the beat), and each zone lights
// as its click sounds. A played zone glows and settles to a held brightness
// until the bar starts again, when the others fade out at once. Each beat row
// has its own color, from the animation Color: the downbeat, the lit beat,
// then two hues spread from them (--anim-pad-1..4; the prototype's fixed
// amber, cyan, green and magenta were replaced 2026-12-14, the "Spread"
// option, so the board follows the Color). With Count and Sub both off
// the lit pads make a heart. On Stop a diagonal ripple runs from the top-left
// corner to the bottom-right, putting the lights out behind it.
//
// The prototype's options were settled 2026-12-14 and locked at its defaults:
// grid 12, pad gap 4px, extra 4px gap between zones, roundness 21%, bevel 65%,
// fill all pads at once, afterglow 800ms, held 34%, fade-out 30ms, flash 40%,
// glow 60% / size 80%, maximum brightness 85%, unlit tint 18%, colors by beat
// row (but see above), heart on, no edge lights or labels, no next-zone cue, Reset = diagonal
// ripple 400ms, wave width 25%, wave brightness 60%. Its own click sounds are
// not used: the app's click plays.
//
// Every frame works out what's lit from the scheduler's recent beats and
// slices (time <= now) -- the whole current bar's -- never by noticing each
// new click (src/animation/CLAUDE.md). Drawn on a canvas in CSS px; colors
// are only --anim-* tokens, read from hidden probe elements (so the animation
// area's Color applies). The plate and unlit pads are a dark device in every
// Color and theme (--anim-pad-plate / -off in index.css). Redraws
// only while something moves.
// ---------------------------------------------------------------------------

const N = 12;
// CSS px. The board fits the frame, at most BOARD_MAX wide.
const BOARD_MAX = 520;
const MARGIN = 16;
const PAD_GAP = 4;
const ZONE_GAP = 4;
const PLATE_PAD = 9;
const PLATE_RADIUS = 14;
const ROUND = 0.21; // of a pad's side
const BEVEL = 0.65;

// Lighting.
const DECAY_TAU = 0.8 / 3; // 800ms afterglow
const HOLD = 0.34; // a played zone's brightness until the bar restarts
const ATTACK_SEC = 0.03;
const FADE_SEC = 0.03; // the others' fade-out when the bar restarts
const FLASH = 0.4; // white flash on the click
const FLASH_TAU = 0.05;
const PEAK = 0.85;
const IDLE_TINT = 0.18;
const BLOOM = 0.6;
const BLOOM_SIZE = 0.8;

// Stop: a diagonal ripple from top-left to bottom-right.
const RESET_SEC = 0.4;
const RESET_BAND = 0.25;
const RESET_FLASH = 0.6;

type RGB = [number, number, number];

// Literal var() strings, so `npm run audit:palette` sees the tokens used.
const TOKENS = {
  plate: 'var(--anim-pad-plate)',
  off: 'var(--anim-pad-off)',
  row1: 'var(--anim-pad-1)',
  row2: 'var(--anim-pad-2)',
  row3: 'var(--anim-pad-3)',
  row4: 'var(--anim-pad-4)',
} as const;
type ColorName = keyof typeof TOKENS;
type Palette = Record<ColorName, RGB>;
const COLOR_NAMES = Object.keys(TOKENS) as ColorName[];

// A computed `color`: "rgb(r, g, b)" / "rgba(...)", or "color(srgb r g b)".
function parseColor(s: string): RGB {
  const n = (s.match(/-?\d*\.?\d+(e-?\d+)?/g) ?? []).map(Number);
  if (n.length < 3) return [128, 128, 128];
  if (s.startsWith('color(')) return [n[0] * 255, n[1] * 255, n[2] * 255];
  return [n[0], n[1], n[2]];
}

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

// Zone edges along one side: `parts` zones over n pads, at the given
// fractions (Swing's long-short) or evenly, each at least one pad.
function bounds(n: number, parts: number, fractions: number[] | null): number[] {
  const b = [0];
  for (let i = 1; i < parts; i++) {
    const want = Math.round((fractions ? fractions[i - 1] : i / parts) * n);
    b.push(Math.min(n - (parts - i), Math.max(b[i - 1] + 1, want)));
  }
  b.push(n);
  return b;
}

// The pads inside a heart (Count and Sub both off).
function heartMask(): Uint8Array {
  const m = new Uint8Array(N * N);
  for (let j = 0; j < N; j++) {
    for (let i = 0; i < N; i++) {
      const x = (((i + 0.5) / N) * 2 - 1) * 1.4;
      const y = (1 - ((j + 0.5) / N) * 2) * 1.3 + 0.22;
      const a = x * x + y * y - 1;
      if (a * a * a - x * x * y * y * y <= 0) m[j * N + i] = 1;
    }
  }
  return m;
}
const HEART = heartMask();

interface Pattern {
  count: CountValue;
  subdivision: SubdivisionValue;
  swing: boolean;
}

interface Layout {
  key: string;
  rows: number;
  cols: number;
  rowZone: number[];
  colZone: number[];
  heart: boolean;
}

function gridLayout({ count, subdivision, swing }: Pattern): Layout {
  const rows = count ?? 1;
  const cols = subdivision ?? 1;
  const colB = bounds(N, cols, subdivision === null ? null : subdivisionFractions(subdivision, swing));
  const rowB = bounds(N, rows, null);
  const colZone: number[] = [];
  const rowZone: number[] = [];
  for (let s = 0; s < cols; s++) for (let i = colB[s]; i < colB[s + 1]; i++) colZone[i] = s;
  for (let r = 0; r < rows; r++) for (let j = rowB[r]; j < rowB[r + 1]; j++) rowZone[j] = r;
  return { key: `${count}-${subdivision}-${swing}`, rows, cols, rowZone, colZone, heart: count === null && subdivision === null };
}

// Each zone's last click (audio time) and, for a zone from an earlier bar,
// when its fade-out began (the bar's restart); null or missing = unlit.
interface Zones {
  tc: (number | null)[];
  fadeT: (number | null)[];
}

// The current bar's lit zones, from the scheduler's recent beats and slices:
// each slice's zone is its beat's row and its own column. Only beats with the
// layout's Count and Sub count (a pattern change re-lays the board).
function zonesAt(lay: Layout, beats: readonly ScheduledBeat[], getScheduler: () => MetronomeScheduler, now: number): Zones {
  const n = lay.rows * lay.cols;
  const tc: (number | null)[] = new Array(n).fill(null);
  const fadeT: (number | null)[] = new Array(n).fill(null);
  const matches = (b: ScheduledBeat) =>
    (b.count ?? 1) === lay.rows && (b.subdivision ?? 1) === lay.cols && b.time <= now;
  // The bar's start: the latest beat 1 (every beat with Count off).
  let barStart = -Infinity;
  for (const b of beats) {
    if (matches(b) && (b.countPosition === null || b.countPosition === 1) && b.time > barStart) barStart = b.time;
  }
  for (const slice of getScheduler().getRecentSlices()) {
    if (slice.time > now) continue;
    // Its beat: the latest one at or before it.
    let owner: ScheduledBeat | null = null;
    for (const b of beats) if (b.time <= slice.time + 1e-6 && (!owner || b.time > owner.time)) owner = b;
    if (!owner || !matches(owner)) continue;
    const r = owner.countPosition === null ? 0 : owner.countPosition - 1;
    const z = r * lay.cols + slice.subIndex;
    if (r >= lay.rows || slice.subIndex >= lay.cols) continue;
    const prev = tc[z];
    if (prev === null || slice.time > prev) tc[z] = slice.time;
  }
  for (let z = 0; z < n; z++) {
    const t = tc[z];
    if (t !== null && t < barStart) fadeT[z] = barStart;
  }
  return { tc, fadeT };
}

// A zone's brightness and white flash at `vt`.
function zoneLevel(zones: Zones, z: number, vt: number): { I: number; fl: number } {
  const tc = zones.tc[z];
  if (tc == null) return { I: 0, fl: 0 };
  const a = vt - tc;
  if (a < 0) return { I: 0, fl: 0 };
  let I = HOLD + (1 - HOLD) * Math.exp(-a / DECAY_TAU);
  I *= 0.3 + 0.7 * Math.min(1, a / ATTACK_SEC);
  const fadeT = zones.fadeT[z];
  if (fadeT != null) {
    const f = 1 - clamp01((vt - fadeT) / FADE_SEC);
    if (f <= 0) return { I: 0, fl: 0 };
    I *= f;
  }
  return { I, fl: FLASH * Math.exp(-a / FLASH_TAU) };
}

const EMPTY_ZONES: Zones = { tc: [], fadeT: [] };

interface GridAnimationProps {
  isPlaying: boolean;
  getScheduler: () => MetronomeScheduler;
  // The gated pattern (MainScreen's useActivePattern): the layout while
  // stopped. While playing the most recent beat's own pattern decides it.
  count: CountValue;
  subdivision: SubdivisionValue;
  swing: boolean;
}

export function GridAnimation({ isPlaying, getScheduler, count, subdivision, swing }: GridAnimationProps) {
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

    // A soft round glow per color, drawn additively over a lit pad.
    const sprites = new Map<string, HTMLCanvasElement>();
    const sprite = (c: RGB) => {
      const k = c.map(Math.round).join(',');
      let s = sprites.get(k);
      if (s) return s;
      s = document.createElement('canvas');
      s.width = s.height = 64;
      const x = s.getContext('2d');
      if (x) {
        const g = x.createRadialGradient(32, 32, 0, 32, 32, 32);
        g.addColorStop(0, `rgba(${k},.95)`);
        g.addColorStop(0.35, `rgba(${k},.4)`);
        g.addColorStop(1, `rgba(${k},0)`);
        x.fillStyle = g;
        x.fillRect(0, 0, 64, 64);
      }
      sprites.set(k, s);
      return s;
    };

    let W = 0;
    let H = 0;
    let dpr = 1;
    let dirty = true;
    const resize = () => {
      W = wrap.clientWidth;
      H = wrap.clientHeight;
      dpr = Math.min(3, window.devicePixelRatio || 1);
      canvas.width = Math.max(1, Math.round(W * dpr));
      canvas.height = Math.max(1, Math.round(H * dpr));
      dirty = true;
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(wrap);

    let lay = gridLayout(live.current);
    let zones = EMPTY_ZONES;
    let wasPlaying = false;
    let lastVt = 0;
    // The Stop ripple: when it began, and the audio time the lights froze at.
    let reset: { start: number; vt: number } | null = null;
    // Whether the last frame drawn had anything still changing.
    let moving = false;
    let rafId = 0;
    let lastHeartbeatAt = 0;

    const rr = (x: number, y: number, w: number, h: number, r: number) => {
      cx.beginPath();
      cx.moveTo(x + r, y);
      cx.arcTo(x + w, y, x + w, y + h, r);
      cx.arcTo(x + w, y + h, x, y + h, r);
      cx.arcTo(x, y + h, x, y, r);
      cx.arcTo(x, y, x + w, y, r);
      cx.closePath();
    };

    function draw(vt: number, ripple: { pos: number } | null): boolean {
      const { rows, cols, rowZone, colZone, heart } = lay;
      cx!.setTransform(dpr, 0, 0, dpr, 0, 0);
      cx!.clearRect(0, 0, W, H);
      // Pad size: the board fits the frame both ways.
      const fixedW = 2 * MARGIN + (N - 1) * PAD_GAP + (cols - 1) * ZONE_GAP;
      const fixedH = 2 * MARGIN + (N - 1) * PAD_GAP + (rows - 1) * ZONE_GAP;
      const p = Math.max(2, Math.min((Math.min(W, BOARD_MAX) - fixedW) / N, (H - fixedH) / N));
      const gw = N * p + fixedW - 2 * MARGIN;
      const gh = N * p + fixedH - 2 * MARGIN;
      const x0 = (W - gw) / 2;
      const y0 = (H - gh) / 2;

      rr(x0 - PLATE_PAD, y0 - PLATE_PAD, gw + 2 * PLATE_PAD, gh + 2 * PLATE_PAD, PLATE_RADIUS);
      const [pr, pg, pb] = pal.plate;
      cx!.fillStyle = `rgb(${pr},${pg},${pb})`;
      cx!.fill();
      cx!.strokeStyle = 'rgba(255,255,255,.07)';
      cx!.lineWidth = 1;
      cx!.stroke();

      const rowColors = [pal.row1, pal.row2, pal.row3, pal.row4];
      const base = pal.off;
      const radius = p * ROUND;
      const glow: { x: number; y: number; k: number; col: RGB }[] = [];
      let changing = false;
      for (let j = 0; j < N; j++) {
        const r = rowZone[j];
        const col = rowColors[r % 4];
        const y = y0 + j * (p + PAD_GAP) + r * ZONE_GAP;
        for (let i = 0; i < N; i++) {
          const s = colZone[i];
          const inHeart = !heart || HEART[j * N + i] === 1;
          let I = 0;
          let fl = 0;
          if (inHeart) {
            const lv = zoneLevel(zones, r * cols + s, vt);
            I = lv.I;
            fl = lv.fl;
            if (I > HOLD + 0.002 || (I > 0 && zones.fadeT[r * cols + s] != null)) changing = true;
          }
          if (ripple) {
            // Lit ahead of the wave, out behind it, a bright band on it.
            const k = ((i + 0.5) / N + (j + 0.5) / N) / 2;
            const m = clamp01((k - (ripple.pos - RESET_BAND / 2)) / RESET_BAND);
            const band = Math.exp(-Math.pow((k - ripple.pos) / (RESET_BAND * 0.45), 2));
            I = I * m + band * RESET_FLASH;
            fl = Math.max(fl, band * 0.35);
          }
          const idleK = heart ? (inHeart ? IDLE_TINT * 1.6 + 0.04 : 0) : IDLE_TINT;
          let cr = base[0] + (col[0] - base[0]) * idleK;
          let cg = base[1] + (col[1] - base[1]) * idleK;
          let cb = base[2] + (col[2] - base[2]) * idleK;
          const k = Math.min(1, I) * PEAK;
          cr += (col[0] - cr) * k;
          cg += (col[1] - cg) * k;
          cb += (col[2] - cb) * k;
          if (fl > 0.01) {
            const f = Math.min(0.7, fl * 0.7);
            cr += (255 - cr) * f;
            cg += (255 - cg) * f;
            cb += (255 - cb) * f;
          }
          const x = x0 + i * (p + PAD_GAP) + s * ZONE_GAP;
          rr(x, y, p, p, radius);
          cx!.fillStyle = `rgb(${cr | 0},${cg | 0},${cb | 0})`;
          cx!.fill();
          cx!.fillStyle = `rgba(255,255,255,${0.13 * BEVEL + k * 0.08})`;
          cx!.fillRect(x + radius * 0.7, y + 1, p - radius * 1.4, 1.3);
          cx!.fillStyle = `rgba(0,0,0,${0.32 * BEVEL})`;
          cx!.fillRect(x + radius * 0.7, y + p - 2, p - radius * 1.4, 1.5);
          if (k > 0.03) glow.push({ x: x + p / 2, y: y + p / 2, k, col });
        }
      }
      if (glow.length) {
        cx!.globalCompositeOperation = 'lighter';
        const sz = p * (1.5 + BLOOM_SIZE * 2.5);
        for (const g of glow) {
          cx!.globalAlpha = Math.min(1, g.k) * BLOOM * 0.75;
          cx!.drawImage(sprite(g.col), g.x - sz / 2, g.y - sz / 2, sz, sz);
        }
        cx!.globalAlpha = 1;
        cx!.globalCompositeOperation = 'source-over';
      }
      return changing;
    }

    function frame() {
      rafId = requestAnimationFrame(frame);
      const nowMs = performance.now();
      const { isPlaying: playing, count: cnt, subdivision: sub, swing: sw } = live.current;
      if (nowMs - lastHeartbeatAt >= HEARTBEAT_INTERVAL_MS) {
        lastHeartbeatAt = nowMs;
        debug('[grid] frame loop alive, playing=', playing);
      }
      if (W <= 0 || H <= 0) return;
      // The animation Color or Light/Dark may change at any time.
      if (nowMs - paletteReadAt > 500) {
        paletteReadAt = nowMs;
        const next = readPalette();
        if (next.key !== paletteKey) {
          paletteKey = next.key;
          pal = next.pal;
          dirty = true;
        }
      }

      const now = getAudioContext().currentTime;
      let vt = now;
      let ripple: { pos: number } | null = null;
      let pattern: Pattern = { count: cnt, subdivision: sub, swing: sw };
      if (playing) {
        reset = null;
        const beats = getScheduler().getRecentBeats();
        let latest: ScheduledBeat | null = null;
        for (const b of beats) if (b.time <= now && (!latest || b.time > latest.time)) latest = b;
        if (latest) pattern = { count: latest.count, subdivision: latest.subdivision, swing: latest.swing };
        const next = gridLayout(pattern);
        if (next.key !== lay.key) lay = next;
        zones = zonesAt(lay, beats, getScheduler, now);
        lastVt = now;
      } else {
        if (wasPlaying) {
          // Stop: the ripple, from the lights as they were -- unless nothing
          // was lit yet, or the Stop was made off screen (animTiming.ts).
          const anyLit = zones.tc.some((t) => t !== null);
          reset = anyLit && !takeSkipStopTransition() ? { start: nowMs / 1000, vt: lastVt } : null;
          if (!reset) zones = EMPTY_ZONES;
          dirty = true;
        }
        if (reset) {
          const f = clamp01((nowMs / 1000 - reset.start) / RESET_SEC);
          vt = reset.vt;
          ripple = { pos: -RESET_BAND / 2 + f * (1 + RESET_BAND) };
          if (f >= 1) {
            reset = null;
            ripple = null;
            zones = EMPTY_ZONES;
            dirty = true;
          }
        }
        if (!reset) {
          const next = gridLayout(pattern);
          if (next.key !== lay.key) {
            lay = next;
            dirty = true;
          }
        }
      }
      wasPlaying = playing;

      if (playing || reset || moving || dirty) {
        moving = draw(vt, ripple);
        dirty = false;
      }
    }

    rafId = requestAnimationFrame(frame);
    return () => {
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [getScheduler]);

  return (
    <div className="pad-grid" ref={wrapRef}>
      <canvas ref={canvasRef} className="pad-grid__canvas" aria-hidden="true" />
      {/* Hidden probes: each one's computed color is a token, resolved for
          the animation area's Color and Light/Dark. */}
      <div ref={probesRef} className="pad-grid__probes" aria-hidden="true">
        {COLOR_NAMES.map((name) => (
          <span key={name} data-token={name} style={{ color: TOKENS[name] }} />
        ))}
      </div>
    </div>
  );
}
