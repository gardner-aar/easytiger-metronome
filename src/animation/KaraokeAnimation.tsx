import { useEffect, useRef } from 'react';
import { getAudioContext } from '../audio/audioEngine';
import type { CountValue, MetronomeScheduler, ScheduledBeat, SubdivisionValue } from '../audio/scheduler';
import { debug } from '../debug/log';
import { BeatProgress, subdivisionFractions, takeSkipStopTransition } from './animTiming';
import {
  getKaraokeColors,
  isKaraokeGridDebugOn,
  publishKaraokeLayout,
  subscribeKaraokeDebug,
  type KaraokeLayoutInfo,
} from '../debug/karaokeDebug';
import '../debug/karaokeDebug.css';
import './KaraokeAnimation.css';

// How often (ms) the rAF loop's own liveness heartbeat logs, at most -- see
// PendulumAnimation.tsx for why these loops have one.
const HEARTBEAT_INTERVAL_MS = 1000;

// ---------------------------------------------------------------------------
// Karaoke (2026-12-17; from the prototype docs/animations/Karaoke-v2.html).
// The spoken count as karaoke lyrics on a dark screen: each beat is a block,
// its number on top and its syllables (& / le li / e & a) placed across it
// by time, so Swing shows. Each word fills with color as its click sounds and
// stays filled until the bar starts again; a ball hops from word to word,
// squashing as it lands. The word just sung pops and glows briefly, the next
// one's outline takes the color just before it's sung, the beats not sounding
// are dimmed, and every word has a short long-shadow and, in Dark, a mirror
// reflection.
// With Count off the number is a heart, which the ball squeezes as it lands.
//
// Only the prototype's default look is kept, locked in, with none of its
// sliders or the options its defaults leave off (Words text, the beat rail,
// the sliding cursor, ball wrap / shadow, heart pump, progressive fill,
// visual delay, its own click sounds: the app's click plays). Light and Dark
// work like the prototype's (KaraokeAnimation.css), but on the animation
// area's own background, with no screen box of its own (2026-12-17). Each
// beat sings in its own color (--anim-beat-1..4, from the since-removed
// Grid's rows: beat 1 the downbeat color, beat 2 the lit beat, 3 and 4 two
// hues spread from them), in place of the prototype's color per syllable.
// The ball is the downbeat color.
//
// The DOM is built here, outside React, and changed only on a pattern change
// or resize; every frame works out what's sung from the scheduler's recent
// beats and slices (time <= now) -- the current bar's, never by noticing each
// new click (src/animation/CLAUDE.md) -- and the ball's hop from BeatProgress.
// ---------------------------------------------------------------------------

// The prototype's defaults, in its own units (CSS px unless noted).
const NUM_MAX_PX = 100; // number size (max)
const SUB_RATIO = 0.5; // syllable size vs number (the prototype's 41% until 2026-12-17)
// A cell is its widest number plus the long shadow's reach once (2026-12-17;
// was twice plus 4px, which left the Count 4 Sub 4 numbers ~36px on a
// phone). A centered number's shadow then runs half a reach into the cell on
// its left, which is a syllable's (or the margin's) spare room. With Sub off
// numbers sit side by side, so they get SOLO_GAP of their size between them
// too, or 1 2 read as 12.
const SOLO_GAP = 0.45;
const HALO = 0.15;
const POP = 0.08;
const CUE_SEC = 0.125; // next-word cue lead
const BALL_R = 10;
const ARC = 80; // hop height at full size
const HOP_MIN = 0.5; // the least hop, as a share of the number's size, when height is short
const SQUASH = 0.45;
const HEART_SQUEEZE = 0.12;
// Stop (2026-12-17): the ball hops home to its resting place above the first
// word in HOME_SEC -- the hop's flight the first HOME_LAND of it, then its
// landing squash easing out -- while the sung words fade out with it.
const HOME_SEC = 0.5;
const HOME_LAND = 0.85;
// The reflection: 60% of the line's height, 8.5px below it (the prototype's
// 75% and 17px until 2026-12-17, shortened to give the text more height).
const REFL_LEN = 0.6;
const REFL_GAP = 8.5;
const REFL_MASK = `linear-gradient(to bottom, transparent ${(1 - REFL_LEN) * 100}%, rgba(0, 0, 0, 0.3) 100%)`;
// Long shadow: light from 40 degrees (top right), 85 degrees high, 36px at 40%.
const LIGHT = (40 * Math.PI) / 180;
const SH_X = -Math.sin(LIGHT);
const SH_Y = Math.cos(LIGHT);
const SH_K = Math.min(3, Math.max(0.3, 1 / Math.tan((85 * Math.PI) / 180)));
const LS_LEN = 36 * SH_K;
// Room kept for the long shadow sideways, in each cell (below, the ~8px it
// drops is inside the reflection gap under every line).
const LS_REACH = Math.abs(SH_X) * LS_LEN;
const PAD_X = 6; // the grid's least margin left and right (was 16)
const PAD_Y = 0; // the grid's margin above and below (8 until 2026-12-17)

const FONT = "'Karaoke Fredoka', 'Trebuchet MS', system-ui, sans-serif";
const SYLLABLES: Record<number, string[]> = { 2: ['&'], 3: ['le', 'li'], 4: ['e', '&', 'a'] };
const HEART_D = 'M12 21.5S2 15.6 2 8.6A5.4 5.4 0 0 1 12 6a5.4 5.4 0 0 1 10 2.6c0 7-10 12.9-10 12.9z';
const HEART_EM = 0.95;
// Literal var() strings, so `npm run audit:palette` sees the tokens used.
const BEAT_COLORS = ['var(--anim-beat-1)', 'var(--anim-beat-2)', 'var(--anim-beat-3)', 'var(--anim-beat-4)'];

// The long shadow as a text-shadow list.
const LS_SHADOW = (() => {
  const n = Math.min(60, Math.max(2, Math.ceil(LS_LEN / 1.5)));
  const out: string[] = [];
  for (let i = 1; i <= n; i++) {
    const d = (LS_LEN * i) / n;
    out.push(`${(SH_X * d).toFixed(1)}px ${(SH_Y * d).toFixed(1)}px 0 var(--anim-karaoke-shade)`);
  }
  return out.join(',');
})();

const clamp01 = (x: number) => Math.min(1, Math.max(0, x));

function heartSvg(shadowFor: number | null): string {
  let paths = `<path d="${HEART_D}"/>`;
  if (shadowFor !== null) {
    // The long shadow, in heart units, under nothing (the heart itself is drawn by the word).
    const n = Math.min(40, Math.max(2, Math.ceil(LS_LEN / 2)));
    const u = (shadowFor * HEART_EM) / 24;
    paths = '';
    for (let i = n; i >= 1; i--) {
      const d = (LS_LEN * i) / n / u;
      paths += `<path d="${HEART_D}" transform="translate(${(SH_X * d).toFixed(2)} ${(SH_Y * d).toFixed(2)})"/>`;
    }
  }
  return `<svg viewBox="0 0 24 22" aria-hidden="true">${paths}</svg>`;
}

interface Pattern {
  count: CountValue;
  subdivision: SubdivisionValue;
  swing: boolean;
}

interface Word {
  el: HTMLSpanElement;
  sh: HTMLDivElement;
  text: string;
  heart: boolean;
  rect: { x: number; y: number; w: number; h: number };
}

interface Built {
  key: string;
  rows: number;
  cols: number;
  heart: boolean;
  onsets: number[]; // each column's start, as a fraction of the beat
  words: Word[][]; // [beat][column]
  cells: HTMLDivElement[][]; // [beat][column]
  // The beats on each line of the grid, top to bottom.
  lines: number[][];
  lineEls: HTMLDivElement[];
  gapEls: HTMLDivElement[]; // the space under each line
}

// The beats on each line: Count 4 two and two, Count 3 one then two (the
// waltz's strong, weak-weak), Count 2 and Count off one line.
function beatLines(count: CountValue): number[][] {
  if (count === 4) return [[0, 1], [2, 3]];
  if (count === 3) return [[0], [1, 2]];
  if (count === 2) return [[0, 1]];
  return [[0]];
}

const patternKey = (p: Pattern) => `${p.count}-${p.subdivision}-${p.swing}`;

// Font metrics, measured once the face is loaded.
const measureCtx = document.createElement('canvas').getContext('2d');
let emCache = new Map<string, number>();
function measureEm(text: string, weight: number): number {
  const k = `${weight}|${text}`;
  const hit = emCache.get(k);
  if (hit !== undefined) return hit;
  let em = 0.6 * text.length;
  if (measureCtx) {
    measureCtx.font = `${weight} 100px ${FONT}`;
    em = measureCtx.measureText(text).width / 100;
  }
  emCache.set(k, em);
  return em;
}
interface KaraokeAnimationProps {
  isPlaying: boolean;
  getScheduler: () => MetronomeScheduler;
  // The gated pattern (MainScreen's useActivePattern): the layout while
  // stopped. While playing the most recent beat's own pattern decides it.
  count: CountValue;
  subdivision: SubdivisionValue;
  swing: boolean;
}

export function KaraokeAnimation({ isPlaying, getScheduler, count, subdivision, swing }: KaraokeAnimationProps) {
  const screenRef = useRef<HTMLDivElement | null>(null);
  const live = useRef({ isPlaying, count, subdivision, swing });
  useEffect(() => {
    live.current = { isPlaying, count, subdivision, swing };
  });

  useEffect(() => {
    const screen = screenRef.current;
    if (!screen) return;
    const shadows = document.createElement('div');
    shadows.className = 'karaoke__shadows';
    const grid = document.createElement('div');
    grid.className = 'karaoke__grid';
    const ball = document.createElement('i');
    ball.className = 'karaoke__ball';
    screen.replaceChildren(shadows, grid, ball);
    screen.style.setProperty('--anim-karaoke-refl-mask', REFL_MASK);
    screen.style.setProperty('--anim-karaoke-refl-gap', `${REFL_GAP}px`);
    screen.style.setProperty('--anim-karaoke-ls', LS_SHADOW);
    screen.style.setProperty('--anim-karaoke-ball-px', `${BALL_R * 2}px`);
    screen.style.setProperty('--anim-karaoke-padx', `${PAD_X}px`);

    let built: Built | null = null;
    let numPx = 60;
    let arc = ARC;
    // What's shown: words sung so far this bar (index into the bar's slots,
    // -1 = none), the word sounding now and its effects, the next-word cue.
    let sung = -1;
    let active: Word | null = null;
    let cue: Word | null = null;
    let current = -1;
    let dirty = true;
    const progress = new BeatProgress();

    const mkWord = (text: string, heart: boolean, numeral: boolean): Word => {
      const el = document.createElement('span');
      el.className = 'karaoke__w' + (heart ? ' is-heart' : '');
      const b = document.createElement('span');
      b.className = 'karaoke__b';
      const f = document.createElement('span');
      f.className = 'karaoke__f';
      f.setAttribute('aria-hidden', 'true');
      if (heart) {
        b.innerHTML = heartSvg(null);
        f.innerHTML = heartSvg(null);
      } else {
        b.textContent = text;
        f.textContent = text;
      }
      el.append(b, f);
      const sh = document.createElement('div');
      sh.className = 'karaoke__sw' + (heart ? ' is-heart' : numeral ? ' is-num' : '');
      if (!heart) sh.textContent = text;
      shadows.appendChild(sh);
      return { el, sh, text, heart, rect: { x: 0, y: 0, w: 0, h: 0 } };
    };

    function build(p: Pattern): Built {
      const rows = p.count ?? 1;
      const cols = p.subdivision ?? 1;
      const heart = p.count === null;
      const onsets = [0, ...subdivisionFractions(p.subdivision, p.swing)];
      const lines = beatLines(p.count);
      grid.textContent = '';
      shadows.textContent = '';
      const top = document.createElement('div');
      grid.appendChild(top);
      const words: Word[][] = [];
      const cells: HTMLDivElement[][] = [];
      const lineEls: HTMLDivElement[] = [];
      const gapEls: HTMLDivElement[] = [top];
      for (const beats of lines) {
        const lineEl = document.createElement('div');
        lineEl.className = 'karaoke__line';
        for (const b of beats) {
          const ws: Word[] = [];
          const cs: HTMLDivElement[] = [];
          for (let c = 0; c < cols; c++) {
            const cell = document.createElement('div');
            cell.className = 'karaoke__cell' + (c === 0 ? ' is-num' : '');
            cell.style.setProperty('--anim-karaoke-beat-c', BEAT_COLORS[b % 4]);
            // Every other beat group, for the alternating colors.
            if (b % 2 === 1) cell.classList.add('is-alt');
            const w = c === 0 ? mkWord(heart ? '' : String(b + 1), heart, true) : mkWord(SYLLABLES[cols][c - 1], false, false);
            cell.appendChild(w.el);
            lineEl.appendChild(cell);
            ws.push(w);
            cs.push(cell);
          }
          words[b] = ws;
          cells[b] = cs;
        }
        const gap = document.createElement('div');
        grid.append(lineEl, gap);
        lineEls.push(lineEl);
        gapEls.push(gap);
      }
      screen!.setAttribute(
        'aria-label',
        `Count lyrics: ${p.count ? `${p.count} beats` : 'no count'}${p.subdivision ? `, subdivision ${p.subdivision}` : ''}`,
      );
      return { key: patternKey(p), rows, cols, heart, onsets, words, cells, lines, lineEls, gapEls };
    }

    // Lays the words out on an invisible grid of equal cells, one character
    // per cell, each centered in its cell and every character on a line
    // sharing one baseline (syllables smaller than the numbers). A cell is
    // as wide as the widest number plus its long shadow. Above the first
    // line is room for the ball's hop; under each line, room for its
    // reflection and the next line's hop -- kept in Light too, so nothing
    // moves between themes. The cells are as big as fit across (at most a
    // NUM_MAX_PX number), then shrink until the whole grid fits the height;
    // the grid is centered both ways. With Swing each syllable is nudged
    // within its cell toward where it falls in time.
    function layout() {
      if (!built) return;
      const { cols: n, heart, onsets, words, lines, lineEls, gapEls } = built;
      const W = screen!.clientWidth;
      const H = screen!.clientHeight;
      if (W <= 0 || H <= 0) return;
      const across = Math.max(...lines.map((l) => l.length)) * n;
      const numEm = heart ? HEART_EM : Math.max(0.5, ...words.map((ws) => measureEm(ws[0].text, 700)));
      const air = n === 1 ? SOLO_GAP : 0;
      const cellOf = (np: number) => (numEm + air) * np + LS_REACH;
      const pxFromWidth = ((W - 2 * PAD_X) / across - LS_REACH) / (numEm + air);
      let px = Math.max(20, Math.min(NUM_MAX_PX, pxFromWidth));
      const pxBeforeHeight = px;
      // The text comes first: the hop gets the height that's left, from
      // HOP_MIN of the number up to its full size (ARC, less below an 80px
      // number). Only if even the least hop doesn't fit does the text shrink.
      // (2026-12-17: the full hop was reserved before, so on a phone two
      // lines -- Count 3 and 4 -- shrank the text and left wide margins.)
      const sizes = (np: number, hop: number) => {
        const lineH = np;
        // Room above a line's words for the ball at the top of its hop.
        const hopRoom = Math.max(0, hop * 1.2 + 2 * BALL_R + 4 - 0.1 * np);
        const reflH = lineH * REFL_LEN + REFL_GAP;
        const between = Math.max(reflH, hopRoom);
        const total = hopRoom + lines.length * lineH + (lines.length - 1) * between + reflH;
        return { lineH, hop, hopRoom, reflH, between, total };
      };
      const availH = H - 2 * PAD_Y;
      let s = sizes(px, HOP_MIN * px);
      for (let i = 0; i < 4 && s.total > availH && px > 20; i++) {
        px = Math.max(20, (px * availH) / s.total);
        s = sizes(px, HOP_MIN * px);
      }
      // The biggest hop that still fits, up to the full one.
      const fullHop = Math.max(HOP_MIN * px, ARC * Math.min(1, px / 80));
      let lo = HOP_MIN * px;
      let hi = fullHop;
      if (sizes(px, hi).total <= availH) lo = hi;
      for (let i = 0; i < 16 && hi - lo > 0.5; i++) {
        const mid = (lo + hi) / 2;
        if (sizes(px, mid).total <= availH) lo = mid;
        else hi = mid;
      }
      s = sizes(px, lo);
      numPx = px;
      arc = s.hop;
      const cellW = cellOf(px);
      const sp = Math.max(12, px * SUB_RATIO);

      grid.style.width = `${across * cellW}px`;
      gapEls.forEach((g, i) => {
        g.style.height = `${i === 0 ? s.hopRoom : i === gapEls.length - 1 ? s.reflH : s.between}px`;
      });
      lineEls.forEach((el, i) => {
        // A line with fewer beats (Count 3's first) is centered over the rest.
        el.style.marginLeft = `${((across - lines[i].length * n) * cellW) / 2}px`;
      });
      // Swing: each syllable nudged from its cell's center by how far its
      // click is from the straight one, as far as its cell allows.
      for (let c = 1; c < n; c++) {
        const sylW = measureEm(SYLLABLES[n][c - 1], 600) * sp;
        const room = Math.max(0, (cellW - sylW) / 2 - 1);
        const nudge = Math.max(-room, Math.min(room, (onsets[c] - c / n) * n * cellW));
        words.forEach((ws) => (ws[c].el.style.left = `${nudge}px`));
      }
      const st = screen!.style;
      st.setProperty('--anim-karaoke-cell-w', `${cellW}px`);
      st.setProperty('--anim-karaoke-line-h', `${s.lineH}px`);
      st.setProperty('--anim-karaoke-num-px', `${px}px`);
      st.setProperty('--anim-karaoke-sub-px', `${sp}px`);
      if (heart) words.forEach((ws) => (ws[0].sh.innerHTML = heartSvg(px)));
      lastLayout = {
        pattern: built.key,
        areaW: W,
        areaH: H,
        availH,
        across,
        lines: lines.length,
        numEm,
        shadowReach: LS_REACH,
        soloGap: air,
        pxFromWidth,
        numPx: px,
        subPx: sp,
        limitedBy: px < pxBeforeHeight - 0.01 ? 'height' : pxFromWidth > NUM_MAX_PX ? 'max size' : 'width',
        cellW,
        gridW: across * cellW,
        gridH: s.total,
        hopFull: fullHop,
        hopMin: HOP_MIN * px,
        hop: s.hop,
        hopRoom: s.hopRoom,
        reflH: s.reflH,
        between: s.between,
      };
      measure();
    }

    // The Karaoke Grid debug view (src/debug/karaokeDebug.ts): the layout's
    // numbers, published for the Debug Overlay's page, and, when switched on,
    // the grid drawn over the animation.
    let lastLayout: Omit<
      KaraokeLayoutInfo,
      'marginL' | 'marginR' | 'marginTop' | 'marginBottom' | 'reflectionShown'
    > | null = null;
    const debugLayer = document.createElement('div');
    debugLayer.className = 'karaoke-debug';
    screen.appendChild(debugLayer);
    function publishDebug() {
      if (!lastLayout) return;
      const sr = screen!.getBoundingClientRect();
      const gr = grid.getBoundingClientRect();
      publishKaraokeLayout({
        ...lastLayout,
        marginL: gr.left - sr.left,
        marginR: sr.right - gr.right,
        marginTop: gr.top - sr.top,
        marginBottom: sr.bottom - gr.bottom,
        reflectionShown: getComputedStyle(screen!).getPropertyValue('--anim-karaoke-reflect').trim() !== 'none',
      });
    }
    function drawDebug() {
      debugLayer.textContent = '';
      debugLayer.hidden = !isKaraokeGridDebugOn();
      if (debugLayer.hidden || !built || !lastLayout) return;
      const sr = screen!.getBoundingClientRect();
      const box = (cls: string, r: { left: number; top: number; width: number; height: number }, label = '') => {
        const d = document.createElement('div');
        d.className = `karaoke-debug__${cls}`;
        d.style.left = `${r.left}px`;
        d.style.top = `${r.top}px`;
        d.style.width = `${r.width}px`;
        d.style.height = `${r.height}px`;
        if (label) d.textContent = label;
        debugLayer.appendChild(d);
      };
      const rel = (el: Element) => {
        const r = el.getBoundingClientRect();
        return { left: r.left - sr.left, top: r.top - sr.top, width: r.width, height: r.height };
      };
      const g = rel(grid);
      const f = (x: number) => String(Math.round(x));
      box('margin', { left: 0, top: 0, width: g.left, height: sr.height }, f(g.left));
      box('margin', { left: g.left + g.width, top: 0, width: sr.width - g.left - g.width, height: sr.height }, f(sr.width - g.left - g.width));
      box('margin', { left: g.left, top: 0, width: g.width, height: g.top }, f(g.top));
      box('margin', { left: g.left, top: g.top + g.height, width: g.width, height: sr.height - g.top - g.height }, f(sr.height - g.top - g.height));
      built.gapEls.forEach((el, i) => {
        const r = { ...rel(el), left: g.left, width: g.width };
        box(i === 0 ? 'ball' : 'refl', r, i === 0 ? `ball ${f(r.height)}` : `${i === built!.gapEls.length - 1 ? 'reflection' : 'reflection / ball'} ${f(r.height)}`);
      });
      // Each cell as a full column of its line (the cell's own box is only as
      // tall as its character).
      built.lineEls.forEach((lineEl) => {
        const l = rel(lineEl);
        for (const cell of lineEl.children) box('cell', { ...rel(cell), top: l.top, height: l.height });
      });
      const panel = document.createElement('pre');
      panel.className = 'karaoke-debug__panel';
      const info = lastLayout;
      panel.textContent = [
        `${info.limitedBy === 'height' ? 'HEIGHT-LIMITED' : info.limitedBy === 'max size' ? 'MAX SIZE' : 'WIDTH-LIMITED'}  num ${f(info.numPx)}px  cell ${f(info.cellW)}`,
        `area ${f(info.areaW)}x${f(info.areaH)}  grid ${f(info.gridW)}x${f(info.gridH)}  hop ${f(info.hop)}/${f(info.hopFull)}`,
      ].join('\n');
      debugLayer.appendChild(panel);
    }
    screen.dataset.colors = getKaraokeColors();
    const unsubscribeDebug = subscribeKaraokeDebug(() => {
      if (debugLayer.hidden === isKaraokeGridDebugOn()) drawDebug();
      screen.dataset.colors = getKaraokeColors();
    });

    // Each word's box in the screen, with no pop or squeeze applied; the
    // long shadows follow them.
    function measure() {
      if (!built) return;
      const sr = screen!.getBoundingClientRect();
      built.words.forEach((ws) =>
        ws.forEach((w, c) => {
          const tr = w.el.style.transform;
          w.el.style.transform = '';
          const r = w.el.getBoundingClientRect();
          w.el.style.transform = tr;
          w.rect = { x: r.left - sr.left, y: r.top - sr.top, w: r.width, h: r.height };
          const q = w.sh.style;
          q.left = `${w.rect.x}px`;
          q.top = `${w.rect.y}px`;
          q.width = `${w.rect.w}px`;
          q.height = `${w.rect.h}px`;
          q.fontSize = `${w.heart || c === 0 ? numPx : Math.max(12, numPx * SUB_RATIO)}px`;
        }),
      );
      dirty = true;
      publishDebug();
      drawDebug();
    }

    const ensureBuilt = (p: Pattern) => {
      if (built && built.key === patternKey(p)) return;
      endHoming();
      built = build(p);
      sung = -1;
      current = -1;
      active = null;
      cue = null;
      layout();
    };

    const anchor = (w: Word) => ({ x: w.rect.x + w.rect.w / 2, y: w.rect.y + w.rect.h * 0.1 - BALL_R * 2 - 4 });
    // Where the ball was last put (its center x, top y), for the hop home.
    let ballX = 0;
    let ballY = 0;
    const placeBall = (x: number, y: number, sx = 1, sy = 1) => {
      ballX = x;
      ballY = y;
      ball.style.transform = `translate(${x - BALL_R}px,${y}px) scale(${sx},${sy})`;
    };

    function showSung(upTo: number, cur: number, playing: boolean) {
      if (!built) return;
      if (upTo !== sung) {
        sung = upTo;
        built.words.forEach((ws, b) =>
          ws.forEach((w, c) => w.el.classList.toggle('is-sung', b * built!.cols + c <= upTo)),
        );
      }
      if (cur !== current) {
        current = cur;
        built.cells.forEach((cs, b) => cs.forEach((cell) => cell.classList.toggle('is-current', b === cur)));
      }
      screen!.classList.toggle('is-playing', playing);
    }
    function setCue(w: Word | null) {
      if (w === cue) return;
      cue?.el.classList.remove('is-next');
      w?.el.classList.add('is-next');
      cue = w;
    }
    function clearFx(w: Word | null) {
      if (!w) return;
      w.el.style.filter = '';
      w.el.style.transform = '';
      w.sh.style.transform = '';
    }

    // The hop home after a Stop (see HOME_SEC).
    let homing: { start: number; x: number; y: number } | null = null;
    function endHoming() {
      if (!homing) return;
      homing = null;
      screen!.style.removeProperty('--anim-karaoke-sung-fade');
      dirty = true;
    }
    function drawHoming(h: { x: number; y: number }, t: number) {
      const first = built?.words[0]?.[0];
      if (!first) return;
      const home = anchor(first);
      // Eased, so it lifts off and lands gently; the arc taller for a longer trip.
      const f = Math.min(1, t / HOME_LAND);
      const p = f < 0.5 ? 2 * f * f : 1 - Math.pow(-2 * f + 2, 2) / 2;
      const dist = Math.hypot(home.x - h.x, home.y - h.y);
      const lift = Math.min(arc * 1.2, Math.max(BALL_R * 2, dist * 0.4));
      const x = h.x + (home.x - h.x) * p;
      const y = h.y + (home.y - h.y) * p - lift * 4 * p * (1 - p);
      // Squash as it lands, then ease back to round.
      const sq =
        t < HOME_LAND ? SQUASH * Math.max(0, 1 - (1 - p) / 0.1) : SQUASH * (1 - (t - HOME_LAND) / (1 - HOME_LAND));
      placeBall(x, y + sq * BALL_R * 0.9, 1 + sq * 0.45, 1 - sq * 0.45);
      screen!.style.setProperty('--anim-karaoke-sung-fade', String(1 - (t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2)));
    }

    function placeIdle() {
      const first = built?.words[0]?.[0];
      if (!first) return;
      const a = anchor(first);
      placeBall(a.x, a.y);
    }

    const ro = new ResizeObserver(() => layout());
    ro.observe(screen);
    let alive = true;
    document.fonts?.load(`700 100px ${FONT}`).then(
      () =>
        document.fonts.load(`600 100px ${FONT}`).then(() => {
          if (!alive) return;
          emCache = new Map();
          layout();
        }),
      () => {},
    );

    let rafId = 0;
    let lastHeartbeatAt = 0;

    function frame() {
      rafId = requestAnimationFrame(frame);
      const nowMs = performance.now();
      const { isPlaying: playing, count: cnt, subdivision: sub, swing: sw } = live.current;
      if (nowMs - lastHeartbeatAt >= HEARTBEAT_INTERVAL_MS) {
        lastHeartbeatAt = nowMs;
        debug('[karaoke] frame loop alive, playing=', playing);
      }
      const now = getAudioContext().currentTime;
      let pattern: Pattern = { count: cnt, subdivision: sub, swing: sw };
      const beats = playing ? getScheduler().getRecentBeats() : [];
      let latest: ScheduledBeat | null = null;
      for (const b of beats) if (b.time <= now && (!latest || b.time > latest.time)) latest = b;
      if (latest) pattern = { count: latest.count, subdivision: latest.subdivision, swing: latest.swing };
      ensureBuilt(pattern);
      if (!built) return;
      const { rows, cols, words, onsets } = built;

      // The slice sounding now, and its beat (the latest at or before it).
      let slot: { b: number; c: number; owner: ScheduledBeat } | null = null;
      if (latest && (latest.count ?? 1) === rows && (latest.subdivision ?? 1) === cols) {
        let sliceTime = -Infinity;
        let sliceSub = 0;
        for (const s of getScheduler().getRecentSlices()) {
          if (s.time <= now && s.time > sliceTime) {
            sliceTime = s.time;
            sliceSub = s.subIndex;
          }
        }
        if (sliceTime >= latest.time - 1e-6 && sliceSub < cols) {
          const b = latest.countPosition === null ? 0 : latest.countPosition - 1;
          if (b < rows) slot = { b, c: sliceSub, owner: latest };
        }
      }

      if (!slot) {
        // Stop: the ball hops home and the sung words fade out -- unless the
        // Stop was made off screen (animTiming.ts), which snaps to rest.
        if (!playing && active && !homing && built && !takeSkipStopTransition()) {
          homing = { start: nowMs, x: ballX, y: ballY };
          words.forEach((ws) => ws.forEach((w) => clearFx(w)));
          active = null;
          setCue(null);
          current = -1;
          built.cells.forEach((cs) => cs.forEach((cell) => cell.classList.remove('is-current')));
          screen!.classList.remove('is-playing');
          progress.reset();
        }
        if (homing && playing) endHoming();
        if (homing) {
          const t = (nowMs - homing.start) / 1000 / HOME_SEC;
          if (t < 1) {
            drawHoming(homing, t);
            return;
          }
          endHoming();
        }
        // Stopped, or not yet at the first click: nothing sung, ball at rest.
        if (active || sung !== -1 || current !== -1 || dirty) {
          clearFx(active);
          active = null;
          setCue(null);
          words.forEach((ws) => ws.forEach((w) => clearFx(w)));
          showSung(-1, -1, false);
          progress.reset();
          placeIdle();
          dirty = false;
        }
        return;
      }
      dirty = false;
      endHoming();

      const { b, c, owner } = slot;
      const w = words[b][c];
      if (w !== active) {
        clearFx(active);
        active = w;
      }
      // Every word up to this one this bar stays filled (a bar restarts at beat 1).
      showSung(b * cols + c, b, true);

      // How far through this word's slot, from the beat's progress.
      const bp = progress.update(getScheduler, now, owner.time, true);
      const from = onsets[c];
      const to = c + 1 < cols ? onsets[c + 1] : 1;
      const p = clamp01((bp - from) / (to - from));
      const beatDur = Math.max(0.01, getScheduler().getNextBeatTime(now) - owner.time);
      const dur = (to - from) * beatDur;
      const remain = (1 - p) * dur;
      const age = now - (owner.time + from * beatDur);

      // The word just sung: a glow and a pop, both fading.
      const h = Math.pow(1 - p, 1.5) * HALO;
      w.el.style.filter = h > 0.02 ? `drop-shadow(0 0 ${(h * 18).toFixed(2)}px var(--anim-karaoke-g1))` : '';
      const pop = POP * Math.max(0, 1 - p * 3);
      if (!w.heart) {
        const tr = pop > 0.001 ? `scale(${1 + pop})` : '';
        w.el.style.transform = tr;
        w.sh.style.transform = tr;
      }

      // The next word, the ball's target.
      const [nb, nc] = c + 1 < cols ? [b, c + 1] : [(b + 1) % rows, 0];
      const nw = words[nb][nc];
      setCue(remain <= CUE_SEC && nw !== w ? nw : null);

      // The heart (Count off): it pops on its click and the ball squeezes it on landing.
      const squeezeOf = (hw: Word) => {
        let q = 0;
        if (w === hw) q = Math.exp(-age / 0.11);
        if (nw === hw) q = Math.max(q, clamp01((p - 0.86) / 0.14));
        return q;
      };
      const hw = words[0][0];
      if (hw.heart) {
        const sc = 1 + (w === hw ? pop : 0);
        const q = squeezeOf(hw);
        const tr = sc !== 1 || q > 0.002 ? `scale(${sc * (1 + HEART_SQUEEZE * q * 0.55)},${sc * (1 - HEART_SQUEEZE * q)})` : '';
        hw.el.style.transform = tr;
        hw.sh.style.transform = tr;
      }
      const hRect = nw.heart ? nw.rect.h : w.heart ? w.rect.h : 0;
      const sqOff = hRect
        ? Math.max(
            (nw.heart ? squeezeOf(nw) : 0) * clamp01((p - 0.85) / 0.15),
            (w.heart ? squeezeOf(w) : 0) * (1 - clamp01(p / 0.15)),
          ) *
          HEART_SQUEEZE *
          hRect *
          0.8
        : 0;

      // The ball: a hop from this word to the next, squashing as it lands.
      const a = anchor(w);
      const z = anchor(nw);
      const hop = arc * Math.min(1.2, Math.max(0.3, dur / 0.45));
      const x = a.x + (z.x - a.x) * p;
      const y = a.y + (z.y - a.y) * p - hop * 4 * p * (1 - p);
      const sq = SQUASH * Math.max(0, 1 - Math.min(p, 1 - p) / 0.1);
      placeBall(x, y + sq * BALL_R * 0.9 + sqOff, 1 + sq * 0.45, 1 - sq * 0.45);
    }

    rafId = requestAnimationFrame(frame);
    return () => {
      alive = false;
      unsubscribeDebug();
      cancelAnimationFrame(rafId);
      ro.disconnect();
    };
  }, [getScheduler]);

  return (
    <div className="karaoke">
      <div className="karaoke__screen" ref={screenRef} role="img" aria-label="Count lyrics" />
    </div>
  );
}
