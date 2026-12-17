import { useEffect, useRef } from 'react';
import { getAudioContext } from '../audio/audioEngine';
import type { CountValue, MetronomeScheduler, ScheduledBeat, SubdivisionValue } from '../audio/scheduler';
import { debug } from '../debug/log';
import { BeatProgress, subdivisionFractions } from './animTiming';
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
const SUB_RATIO = 0.41; // syllable size vs number
const MIN_GAP = 0.13; // between characters, share of the number size
const OFF_SLOT = 1.1; // Count off: width per character, share of the number size
const BLOCK_MIN_W = 140; // a beat block's width, to decide how many fit a row
const HALO = 0.15;
const POP = 0.08;
const CUE_SEC = 0.125; // next-word cue lead
const BALL_R = 10;
const ARC = 80; // hop height at full size
const SQUASH = 0.45;
const HEART_SQUEEZE = 0.12;
const REFL_LEN = 0.75;
const REFL_GAP = 17;
const REFL_MASK = 'linear-gradient(to bottom, transparent 25%, rgba(0, 0, 0, 0.3) 100%)';
// Long shadow: light from 40 degrees (top right), 85 degrees high, 36px at 40%.
const LIGHT = (40 * Math.PI) / 180;
const SH_X = -Math.sin(LIGHT);
const SH_Y = Math.cos(LIGHT);
const SH_K = Math.min(3, Math.max(0.3, 1 / Math.tan((85 * Math.PI) / 180)));
const LS_LEN = 36 * SH_K;
// Room kept for the long shadow sideways (between characters) and below.
const LS_REACH = Math.abs(SH_X) * LS_LEN;
const LS_DROP = Math.max(0, SH_Y) * LS_LEN;
const PAD_X = 16;
const PAD_Y = 8;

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
  blocks: HTMLDivElement[];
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
// The share of the line box below the baseline.
function baseFrac(): number {
  if (!measureCtx) return 0.13;
  measureCtx.font = `700 100px ${FONT}`;
  const m = measureCtx.measureText('x');
  const a = m.fontBoundingBoxAscent;
  const d = m.fontBoundingBoxDescent;
  return a && d ? 1 - ((100 - (a + d)) / 2 + a) / 100 : 0.13;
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
    const line = document.createElement('div');
    line.className = 'karaoke__line';
    const ball = document.createElement('i');
    ball.className = 'karaoke__ball';
    screen.replaceChildren(shadows, line, ball);
    screen.style.setProperty('--anim-karaoke-refl-mask', REFL_MASK);
    screen.style.setProperty('--anim-karaoke-ls', LS_SHADOW);
    screen.style.setProperty('--anim-karaoke-ball-px', `${BALL_R * 2}px`);
    screen.style.setProperty('--anim-karaoke-padx', `${PAD_X}px`);

    let built: Built | null = null;
    // The reflection shows in Dark only (KaraokeAnimation.css's
    // --anim-karaoke-refl); the layout leaves room for it only then.
    const reflOn = () => getComputedStyle(screen).getPropertyValue('--anim-karaoke-refl').trim() === '1';
    let refl = reflOn();
    let reflReadAt = performance.now();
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
      line.textContent = '';
      shadows.textContent = '';
      const words: Word[][] = [];
      const blocks: HTMLDivElement[] = [];
      for (let b = 0; b < rows; b++) {
        const blk = document.createElement('div');
        blk.className = 'karaoke__beat' + (cols === 1 ? ' is-solo' : '');
        blk.style.setProperty('--anim-karaoke-c', BEAT_COLORS[b % 4]);
        const row = document.createElement('div');
        row.className = 'karaoke__row';
        const num = document.createElement('div');
        num.className = 'karaoke__num';
        const subs = document.createElement('div');
        subs.className = 'karaoke__subs';
        const ws = [mkWord(heart ? '' : String(b + 1), heart, true)];
        num.appendChild(ws[0].el);
        for (let c = 1; c < cols; c++) {
          const w = mkWord(SYLLABLES[cols][c - 1], false, false);
          subs.appendChild(w.el);
          ws.push(w);
        }
        row.append(num, subs);
        blk.appendChild(row);
        line.appendChild(blk);
        words.push(ws);
        blocks.push(blk);
      }
      screen!.setAttribute(
        'aria-label',
        `Count lyrics: ${p.count ? `${p.count} beats` : 'no count'}${p.subdivision ? `, subdivision ${p.subdivision}` : ''}`,
      );
      return { key: patternKey(p), rows, cols, heart, onsets, words, blocks };
    }

    // Sizes everything to the screen: the number as big as fits (at most
    // NUM_MAX_PX) across, then shrunk until the rows, their reflections and
    // the ball's hop above the first row fit its height too.
    function layout() {
      if (!built) return;
      const { rows, cols: n, heart, onsets, words, blocks } = built;
      const W = screen!.clientWidth;
      const H = screen!.clientHeight;
      if (W <= 0 || H <= 0) return;
      const inner = W - 2 * PAD_X;
      let perRow = Math.max(1, Math.min(rows, Math.floor(inner / BLOCK_MIN_W)));
      if (rows === 4 && perRow === 3) perRow = 2;
      const gridRows = Math.ceil(rows / perRow);
      let blockW = inner / perRow - 12;
      const offMode = heart && n > 1;
      if (offMode) blockW = Math.min(blockW, OFF_SLOT * NUM_MAX_PX * n);
      const emN = words.map((ws) => (heart ? HEART_EM : measureEm(ws[0].text, 700)));
      const boxEm = Math.max(0.5, ...emN);
      const emS = [0];
      let sumS = 0;
      for (let c = 1; c < n; c++) {
        emS[c] = measureEm(SYLLABLES[n][c - 1], 600);
        sumS += emS[c];
      }
      let px =
        n > 1 ? ((blockW - (n - 1) * LS_REACH) / (boxEm + SUB_RATIO * sumS + (n - 1) * MIN_GAP)) * 0.99 : (blockW * 0.92) / boxEm;
      px = Math.max(20, Math.min(NUM_MAX_PX, px));
      const bf = baseFrac();
      const sizes = (np: number) => {
        const sp = Math.max(12, np * SUB_RATIO);
        const numBoxH = np * 1.12;
        const subTop = numBoxH - bf * np - (1 - bf) * sp;
        const rowH = n > 1 ? Math.max(numBoxH, subTop + sp) : numBoxH;
        const rfExtra = refl ? rowH * REFL_LEN + REFL_GAP : 0;
        // The hop scales down with the words below its full-size number.
        const hop = ARC * Math.min(1, np / 80);
        // Room above the first row's words for the ball at the top of its hop.
        const top = Math.max(0, hop * 1.2 + 2 * BALL_R + 4 - 0.22 * np);
        const total = top + gridRows * (rowH + rfExtra) + (gridRows - 1) * LS_DROP;
        return { sp, numBoxH, subTop, rowH, rfExtra, hop, top, total };
      };
      let s = sizes(px);
      for (let i = 0; i < 4 && s.total > H - 2 * PAD_Y && px > 20; i++) {
        px = Math.max(20, (px * (H - 2 * PAD_Y)) / s.total);
        s = sizes(px);
      }
      numPx = px;
      arc = s.hop;
      // With Count off, a block as wide as its (maybe height-shrunk) words.
      if (offMode) blockW = Math.min(blockW, OFF_SLOT * px * n);

      blocks.forEach((bl) => {
        bl.style.width = offMode ? `${blockW + 12}px` : '';
        bl.style.justifySelf = offMode ? 'center' : '';
      });
      words.forEach((ws) => {
        const el = ws[0].el;
        if (heart) {
          el.style.width = '';
          el.classList.remove('is-tab');
        } else {
          el.style.width = `${boxEm * px}px`;
          el.classList.add('is-tab');
        }
      });
      // Syllable positions: by time across the beat, or with Count off,
      // spread over the (narrower) block with room between them.
      if (n > 1) {
        const wsP = emS.map((e) => e * s.sp);
        const x = [0];
        if (offMode) {
          const last = n - 1;
          const span = blockW - wsP[last];
          const minG = MIN_GAP * px + LS_REACH;
          for (let c = 1; c < n; c++) {
            x[c] = (onsets[c] / onsets[last]) * span;
            x[c] = Math.max(x[c], (c === 1 ? boxEm * px : x[c - 1] + wsP[c - 1]) + minG);
          }
        } else {
          for (let c = 1; c < n; c++) x[c] = onsets[c] * blockW;
        }
        words.forEach((ws) => {
          for (let c = 1; c < n; c++) ws[c].el.style.setProperty('--anim-karaoke-x', String(x[c] / blockW));
        });
      }
      const st = screen!.style;
      st.setProperty('--anim-karaoke-cols', String(perRow));
      st.setProperty('--anim-karaoke-gy', `${LS_DROP}px`);
      st.setProperty('--anim-karaoke-top', `${s.top}px`);
      st.setProperty('--anim-karaoke-num-px', `${px}px`);
      st.setProperty('--anim-karaoke-sub-px', `${s.sp}px`);
      st.setProperty('--anim-karaoke-num-box-h', `${s.numBoxH}px`);
      st.setProperty('--anim-karaoke-sub-top', `${s.subTop}px`);
      st.setProperty('--anim-karaoke-row-h', `${s.rowH}px`);
      st.setProperty('--anim-karaoke-rf-extra', `${s.rfExtra}px`);
      if (heart) words.forEach((ws) => (ws[0].sh.innerHTML = heartSvg(px)));
      measure();
    }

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
    }

    const ensureBuilt = (p: Pattern) => {
      if (built && built.key === patternKey(p)) return;
      built = build(p);
      sung = -1;
      current = -1;
      active = null;
      cue = null;
      layout();
    };

    const anchor = (w: Word) => ({ x: w.rect.x + w.rect.w / 2, y: w.rect.y + w.rect.h * 0.1 - BALL_R * 2 - 4 });
    const placeBall = (x: number, y: number, sx = 1, sy = 1) => {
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
        built.blocks.forEach((bl, b) => bl.classList.toggle('is-current', b === cur));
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
      // Light/Dark may change at any time.
      if (nowMs - reflReadAt > 500) {
        reflReadAt = nowMs;
        const r = reflOn();
        if (r !== refl) {
          refl = r;
          layout();
        }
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
