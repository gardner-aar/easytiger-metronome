// Renders every Settings > Color combination to PDFs you can open offline, on
// any monitor or device (docs/color-candidates.md, "Offline color sheets").
//
//   npm run sheets                      everything: every main x every animation x Light/Dark
//   npm run sheets -- --only h165-rich  just some mains (comma-separated palette keys)
//   npm run sheets -- --force           re-capture even where screenshots are cached
//
// One PDF per MAIN palette, named M24_emerald-rich.pdf: an overview page for
// Light and one for Dark (that main with each animation palette),
// then a phone-sized page per combination. Plus 00_INDEX.pdf: the legend and the
// "same palette on both areas" screens of every palette, for a first look.
//
// The screenshots are the REAL app (its dev server, in headless Chrome at
// 390x844 @2x) with Count 3, Sub @2, the Pendulum and the Beat Counter,
// playing, then frozen on the same frame every time (beat 2) by
// suspending the AudioContext -- the animations read the audio clock, so it
// holds that frame still. The animation palette is swapped on the animation
// frame's data-anim-hue, exactly what the app does.
//
// Every combination is labeled M<main>-A<animation>-<L|D>, e.g. M07-A12-L, with
// the numbers following ALL_KEYS order (00_INDEX.pdf lists them).
//
// Needs Google Chrome (CHROME_PATH to override its location). Screenshots are
// cached in <out>/.cache so a layout change doesn't re-capture; delete it or
// pass --force to redo them.

import { spawn, type ChildProcess } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { ALL_KEYS, ALL_PALETTES, HUES, paletteLabel, type PaletteKey } from '../src/settings/explorerPalettes.ts';

const SIZE = { width: 390, height: 844, scale: 2 };
const APP_STATE_KEY = 'm4teachers.appState.v1';
const WORKERS = 3;
const CHROME =
  process.env.CHROME_PATH ?? '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';

type Mode = 'light' | 'dark';
const MODES: readonly Mode[] = ['light', 'dark'];
const MODE_CODE: Record<Mode, string> = { light: 'L', dark: 'D' };
const MODE_NAME: Record<Mode, string> = { light: 'Light', dark: 'Dark' };

const args = process.argv.slice(2);
const flag = (name: string) => args.includes(`--${name}`);
const option = (name: string) => {
  const at = args.indexOf(`--${name}`);
  return at >= 0 ? args[at + 1] : undefined;
};
const OUT = resolve(option('out') ?? 'color-sheets');
const CACHE = join(OUT, '.cache');
const FORCE = flag('force');

// ---- Labels ---------------------------------------------------------------

const pad2 = (n: number) => String(n).padStart(2, '0');
const mainId = (i: number) => `M${pad2(i + 1)}`;
const animId = (i: number) => `A${pad2(i + 1)}`;
const slug = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
const comboId = (m: number, a: number, mode: Mode) => `${mainId(m)}-${animId(a)}-${MODE_CODE[mode]}`;
const pdfName = (m: number) => `${mainId(m)}_${slug(paletteLabel(ALL_KEYS[m]))}.pdf`;

const only = option('only')?.split(',') ?? null;
if (only) {
  const bad = only.filter((k) => !(ALL_KEYS as readonly string[]).includes(k));
  if (bad.length) throw new Error(`Unknown palette key(s): ${bad.join(', ')}. Valid: ${ALL_KEYS.join(', ')}`);
}
const MAINS = ALL_KEYS.map((_, i) => i).filter((i) => !only || only.includes(ALL_KEYS[i]));

// ---- Chrome DevTools Protocol, without a dependency -------------------------

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

interface Cdp {
  send: (method: string, params?: object) => Promise<any>;
  evaluate: (expression: string) => Promise<any>;
  close: () => void;
}

async function launchChrome(port: number): Promise<{ cdp: Cdp; stop: () => Promise<void> }> {
  if (!existsSync(CHROME)) throw new Error(`Chrome not found at ${CHROME} (set CHROME_PATH)`);
  const profile = mkdtempSync(join(tmpdir(), 'colorsheets-'));
  const proc = spawn(
    CHROME,
    [
      '--headless=new',
      `--remote-debugging-port=${port}`,
      `--user-data-dir=${profile}`,
      '--autoplay-policy=no-user-gesture-required',
      '--mute-audio',
      '--hide-scrollbars',
      '--force-color-profile=srgb',
      'about:blank',
    ],
    { stdio: 'ignore' },
  );
  let wsUrl: string | undefined;
  for (let i = 0; i < 100 && !wsUrl; i++) {
    try {
      const targets = (await (await fetch(`http://127.0.0.1:${port}/json/list`)).json()) as { type: string; webSocketDebuggerUrl: string }[];
      wsUrl = targets.find((t) => t.type === 'page')?.webSocketDebuggerUrl;
    } catch {
      // not up yet
    }
    if (!wsUrl) await sleep(150);
  }
  if (!wsUrl) throw new Error('Chrome did not start');
  const ws = new WebSocket(wsUrl);
  await new Promise((r) => (ws.onopen = r));
  let nextId = 0;
  const waiting = new Map<number, (m: any) => void>();
  ws.onmessage = (e) => {
    const m = JSON.parse(String(e.data));
    waiting.get(m.id)?.(m);
  };
  const send: Cdp['send'] = (method, params = {}) =>
    new Promise((res, rej) => {
      const id = ++nextId;
      waiting.set(id, (m) => {
        waiting.delete(id);
        if (m.error) rej(new Error(`${method}: ${JSON.stringify(m.error)}`));
        else res(m.result);
      });
      ws.send(JSON.stringify({ id, method, params }));
    });
  const evaluate: Cdp['evaluate'] = async (expression) => {
    const r = await send('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
    if (r.exceptionDetails) throw new Error(JSON.stringify(r.exceptionDetails.exception?.description ?? r.exceptionDetails));
    return r.result.value;
  };
  return {
    cdp: { send, evaluate, close: () => ws.close() },
    stop: async () => {
      ws.close();
      const exited = new Promise((r) => proc.once('exit', r));
      proc.kill();
      await exited;
      // Chrome can still be flushing into its profile as it exits.
      try {
        rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
      } catch {
        // a leftover temp dir is harmless
      }
    },
  };
}

// ---- The dev server ----------------------------------------------------------

async function startDevServer(): Promise<{ url: string; stop: () => void }> {
  const given = option('url');
  if (given) return { url: given, stop: () => {} };
  const port = 5188;
  const url = `http://localhost:${port}/`;
  const proc: ChildProcess = spawn('node_modules/.bin/vite', ['--port', String(port), '--strictPort'], { stdio: 'ignore' });
  for (let i = 0; i < 100; i++) {
    try {
      if ((await fetch(url)).ok) return { url, stop: () => proc.kill() };
    } catch {
      // not up yet
    }
    await sleep(200);
  }
  proc.kill();
  throw new Error(`The dev server did not start on ${url}`);
}

// ---- Capturing --------------------------------------------------------------

const shotPath = (m: number, a: number, mode: Mode) => join(CACHE, mainId(m), `${comboId(m, a, mode)}.png`);
const isCaptured = (m: number, mode: Mode) => ALL_KEYS.every((_, a) => existsSync(shotPath(m, a, mode)));

// Sets up the saved settings from the URL hash before the app reads them.
const SEED_SCRIPT = `try {
  const s = decodeURIComponent(location.hash.slice(1));
  if (s) localStorage.setItem(${JSON.stringify(APP_STATE_KEY)}, s);
} catch {}`;

// Plays, and freezes on beat 2's click: the Beat Counter then shows all three
// states at once -- beat 1's number and dot played (dark), the 2 current
// (enlarged), the rest still lit. Suspending the AudioContext stops the clock
// the animations read, so the frame holds still.
const CURRENT_ITEM = `[...document.querySelectorAll('.beat-counter__item')].findIndex((e) => e.classList.contains('beat-counter__item--current'))`;
const FREEZE_SCRIPT = `new Promise((resolve, reject) => {
  const started = performance.now();
  const timer = setInterval(async () => {
    // Count 3 x Sub 2: 1 . 2 . 3 . -- item 2 is the "2".
    if (${CURRENT_ITEM} === 2) {
      clearInterval(timer);
      const engine = await import('/src/audio/audioEngine.ts');
      await engine.getAudioContext().suspend();
      resolve(true);
    } else if (performance.now() - started > 20000) {
      clearInterval(timer);
      reject(new Error('never reached beat 2'));
    }
  }, 4);
})`;

async function captureJob(cdp: Cdp, url: string, m: number, mode: Mode): Promise<void> {
  const main = ALL_KEYS[m];
  const [, deg, vividness] = /^h(\d+)-(soft|rich)$/.exec(main)!;
  const state = {
    bpm: 100,
    animationKey: 'pendulum',
    beatCounter: true,
    beatCounterStartLit: true,
    clickConfig: { count: 3, subdivision: 2, swing: false },
    theme: mode,
    mainColor: HUES.find((h) => h.deg === Number(deg))!.name,
    animationColor: HUES.find((h) => h.deg === Number(deg))!.name,
    colorVividness: vividness,
  };
  // Via about:blank so it is a real load (and the seed runs), not a same-page hash change.
  await cdp.send('Page.navigate', { url: 'about:blank' });
  await cdp.send('Page.navigate', { url: `${url}#${encodeURIComponent(JSON.stringify(state))}` });
  // The first load after the dev server starts is slow (it transforms the app on demand).
  for (let i = 0; ; i++) {
    if (await cdp.evaluate(`!!document.querySelector('button[aria-label="Play"]')`).catch(() => false)) break;
    if (i > 400) throw new Error(`${main}/${mode}: the app never showed its Play button`);
    await sleep(100);
  }
  await cdp.evaluate(`document.fonts.ready.then(() => true)`);
  await cdp.evaluate(`document.querySelector('button[aria-label="Play"]').click(); true`);
  await cdp.evaluate(FREEZE_SCRIPT);
  await sleep(500);
  // Nothing animates from here on, so a palette swap lands immediately. (The
  // "Ready to work offline" toast is the dev server's service worker, not the app.)
  await cdp.evaluate(
    `const s = document.createElement('style'); s.textContent = '*{transition:none!important;animation:none!important} .pwa-toast,.pwa-banner{display:none!important}'; document.head.appendChild(s); true`,
  );
  mkdirSync(join(CACHE, mainId(m)), { recursive: true });

  for (let a = 0; a < ALL_KEYS.length; a++) {
    const anim = ALL_KEYS[a];
    const seen = await cdp.evaluate(`(async () => {
      const frame = document.querySelector('.main-screen__animation-frame');
      frame.setAttribute('data-anim-hue', ${JSON.stringify(anim)});
      await new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r)));
      return JSON.stringify({
        hue: document.documentElement.getAttribute('data-hue'),
        theme: document.documentElement.getAttribute('data-theme'),
        on: getComputedStyle(frame).getPropertyValue('--anim-on').trim().toLowerCase(),
        item: ${CURRENT_ITEM},
      });
    })()`);
    const got = JSON.parse(seen) as { hue: string; theme: string; on: string; item: number };
    // What's on screen must be what the label says.
    const want = ALL_PALETTES[anim].highlight.toLowerCase();
    if (got.hue !== main || got.theme !== mode || got.item !== 2 || got.on !== want) {
      throw new Error(`${comboId(m, a, mode)}: expected ${main}/${mode}/counter on 2/--anim-on ${want}, got ${seen}`);
    }
    const shot = await cdp.send('Page.captureScreenshot', { format: 'png' });
    writeFileSync(shotPath(m, a, mode), Buffer.from(shot.data, 'base64'));
  }
}

async function captureAll(url: string): Promise<void> {
  const jobs = MAINS.flatMap((m) => MODES.map((mode) => ({ m, mode }))).filter(({ m, mode }) => FORCE || !isCaptured(m, mode));
  if (!jobs.length) return console.log('Screenshots are all cached.');
  console.log(`Capturing ${jobs.length} of ${MAINS.length * MODES.length} main/mode pages (${ALL_KEYS.length} screenshots each)...`);
  let done = 0;
  await Promise.all(
    Array.from({ length: Math.min(WORKERS, jobs.length) }, async (_, w) => {
      const { cdp, stop } = await launchChrome(9340 + w);
      try {
        await cdp.send('Page.enable');
        await cdp.send('Emulation.setDeviceMetricsOverride', { ...SIZE, deviceScaleFactor: SIZE.scale, mobile: true });
        await cdp.send('Page.addScriptToEvaluateOnNewDocument', { source: SEED_SCRIPT });
        for (let job = jobs.shift(); job; job = jobs.shift()) {
          // Once more if it fails: the dev server can reload the page mid-run while it
          // pre-bundles dependencies for the first time.
          await captureJob(cdp, url, job.m, job.mode).catch(() => captureJob(cdp, url, job.m, job.mode));
          console.log(`  ${++done}/${done + jobs.length}  ${mainId(job.m)} ${paletteLabel(ALL_KEYS[job.m])}, ${MODE_NAME[job.mode]}`);
        }
      } finally {
        await stop();
      }
    }),
  );
}

// ---- The sheets ---------------------------------------------------------------

// The animation frame's box in the 390x844 screen, plus a little margin.
const CROP = { x: 10, y: 28, w: 372, h: 362 };
const TILE_SCALE = 0.75;
const WALL_SCALE = 0.5;
const GAP = 14;
const LABEL_H = 50;
const PAGE_PAD = 40;
const HEADER_H = 96;

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
// The HTML sits in CACHE, next to the per-main screenshot folders.
const rel = (path: string) => path.slice(CACHE.length + 1).split('/').map(encodeURIComponent).join('/');
const swatch = (key: PaletteKey) => `<i class="sw" style="background:${ALL_PALETTES[key].highlight}"></i>`;

// The tile is a crop of the animation area, with the full screenshot behind it
// (the same image file as the phone page, so the PDF holds it once).
function cropTile(src: string, code: string, caption: string, isSame: boolean): string {
  const w = CROP.w * TILE_SCALE;
  const h = CROP.h * TILE_SCALE;
  return `<figure class="tile${isSame ? ' same' : ''}" style="width:${w}px">
    <div class="crop" style="width:${w}px;height:${h}px"><img src="${src}" style="width:${SIZE.width * TILE_SCALE}px;left:${-CROP.x * TILE_SCALE}px;top:${-CROP.y * TILE_SCALE}px"></div>
    <figcaption><b>${code}</b>${caption}</figcaption>
  </figure>`;
}

function overviewPage(m: number, mode: Mode): string {
  const cols = 6;
  const rows = Math.ceil(ALL_KEYS.length / cols);
  const tileW = CROP.w * TILE_SCALE;
  const width = PAGE_PAD * 2 + cols * tileW + (cols - 1) * GAP;
  const height = HEADER_H + PAGE_PAD * 2 + rows * (CROP.h * TILE_SCALE + LABEL_H + GAP);
  const tiles = ALL_KEYS.map((anim, a) =>
    cropTile(rel(shotPath(m, a, mode)), comboId(m, a, mode), `${swatch(anim)}${esc(paletteLabel(anim))}${a === m ? ' <em>= main</em>' : ''}`, a === m),
  ).join('');
  return `<section class="page" style="page:p${Math.round(width)}x${Math.round(height)};width:${width}px;height:${height}px">
    <header><h1>${mainId(m)} ${swatch(ALL_KEYS[m])}${esc(paletteLabel(ALL_KEYS[m]))} <small>main area, ${MODE_NAME[mode].toUpperCase()}</small></h1>
    <p>Animation area shown in each of the ${ALL_KEYS.length} palettes (A01&ndash;A${ALL_KEYS.length}). Count 3, Sub @2, Pendulum + Beat Counter. The framed one is the same palette on both areas.</p></header>
    <div class="grid" style="grid-template-columns:repeat(${cols},${tileW}px)">${tiles}</div>
  </section>`;
}

function phonePage(m: number, a: number, mode: Mode): string {
  const main = ALL_KEYS[m];
  const anim = ALL_KEYS[a];
  return `<section class="page phone">
    <div class="cap"><b>${comboId(m, a, mode)}</b>
    <span>Main ${swatch(main)}${esc(paletteLabel(main))} + Animation ${swatch(anim)}${esc(paletteLabel(anim))} &middot; ${MODE_NAME[mode]}</span></div>
    <img src="${rel(shotPath(m, a, mode))}">
  </section>`;
}

const CSS = `
  @page phone { size: ${SIZE.width}px ${SIZE.height + 62}px; margin: 0 }
  * { box-sizing: border-box }
  html, body { margin: 0; background: #8a8a8a; color: #111; font: 14px/1.3 -apple-system, "Helvetica Neue", Arial, sans-serif }
  .page { break-after: page; overflow: hidden; background: #8a8a8a; padding: ${PAGE_PAD}px }
  .page:last-child { break-after: auto }
  .page.phone { page: phone; width: ${SIZE.width}px; height: ${SIZE.height + 62}px; padding: 0; background: #fff }
  .cap { height: 62px; padding: 8px 12px; background: #fff; color: #111 }
  .cap b { display: block; font: 700 21px/1.1 ui-monospace, Menlo, monospace }
  .cap span { font-size: 12px }
  .phone img { display: block; width: ${SIZE.width}px; height: ${SIZE.height}px }
  header { height: ${HEADER_H}px; color: #fff }
  h1 { margin: 0 0 6px; font-size: 30px; text-shadow: 0 1px 2px rgba(0,0,0,.45) }
  h1 small { font-size: 16px; font-weight: 600; opacity: .95 }
  header p { margin: 0; font-size: 14px; text-shadow: 0 1px 2px rgba(0,0,0,.45) }
  .grid { display: grid; gap: ${GAP}px }
  .tile { margin: 0 }
  .tile.same { outline: 4px solid #111; outline-offset: 3px }
  .crop { position: relative; overflow: hidden; background: #fff }
  .crop img { position: absolute; display: block }
  figcaption { height: ${LABEL_H}px; padding: 4px 6px; background: #fff; font-size: 12px }
  figcaption b { display: block; font: 700 13px/1.2 ui-monospace, Menlo, monospace }
  figcaption em { font-style: normal; font-weight: 700 }
  .sw { display: inline-block; width: 11px; height: 11px; margin: 0 5px 0 1px; border-radius: 50%; vertical-align: -1px; box-shadow: inset 0 0 0 1px rgba(0,0,0,.35) }
  h1 .sw { width: 20px; height: 20px; box-shadow: inset 0 0 0 1px rgba(0,0,0,.35), 0 0 0 1px rgba(255,255,255,.7) }
  table { border-collapse: collapse; background: #fff; font-size: 13px }
  td, th { padding: 3px 10px; text-align: left; border-bottom: 1px solid #ddd }
  code { font: 12px ui-monospace, Menlo, monospace }
  .note { max-width: 900px; margin: 0 0 14px; color: #fff; font-size: 14px; text-shadow: 0 1px 2px rgba(0,0,0,.45) }
`;

// Distinct @page sizes for the overview/wall pages, each named after its size.
function pageRules(html: string): string {
  const sizes = new Set([...html.matchAll(/page:(p\d+x\d+)/g)].map((x) => x[1]));
  return [...sizes]
    .map((s) => {
      const [w, h] = s.slice(1).split('x');
      return `@page ${s} { size: ${w}px ${h}px; margin: 0 }`;
    })
    .join('\n');
}

const document_ = (body: string) => `<!doctype html><meta charset="utf-8"><style>${CSS}${pageRules(body)}</style>${body}`;

function mainDocument(m: number): string {
  const phones = MODES.flatMap((mode) => ALL_KEYS.map((_, a) => phonePage(m, a, mode))).join('');
  return document_(MODES.map((mode) => overviewPage(m, mode)).join('') + phones);
}

function indexDocument(): string {
  const cols = 10;
  const w = SIZE.width * WALL_SCALE;
  const h = SIZE.height * WALL_SCALE;
  const width = PAGE_PAD * 2 + cols * w + (cols - 1) * GAP;
  const wallHeight = HEADER_H + PAGE_PAD * 2 + Math.ceil(ALL_KEYS.length / cols) * (h + LABEL_H + GAP);
  const legendW = 1100;
  const legendH = 250 + ALL_KEYS.length * 26;

  const legend = `<section class="page" style="page:p${legendW}x${legendH};width:${legendW}px;height:${legendH}px">
    <header><h1>Color sheets &mdash; index</h1></header>
    <p class="note">Every screen is the real app: Count 3, Sub @2, the Pendulum with the Beat Counter, frozen on beat 2. A label like <b>M07-A12-L</b> is
    Main <b>M07</b> + Animation <b>A12</b> in <b>L</b>ight (<b>D</b> = Dark).
    One PDF per main palette (M24_emerald-rich.pdf, ...): overview pages first, then one page per combination.
    A frozen frame can't show motion, and every screen renders it a little differently &mdash; that difference is what
    you're comparing.</p>
    <table><tr><th>ID</th><th>Color</th><th>Key</th><th>Sheet</th></tr>
    ${ALL_KEYS.map((k, i) => `<tr><td><b>${mainId(i)} / ${animId(i)}</b></td><td>${swatch(k)}${esc(paletteLabel(k))}</td><td><code>${k}</code></td><td><code>${pdfName(i)}</code></td></tr>`).join('')}
    </table></section>`;

  const wall = (mode: Mode) => {
    const tiles = ALL_KEYS.map(
      (k, i) => `<figure class="tile" style="width:${w}px">
        <img src="${rel(shotPath(i, i, mode))}" style="display:block;width:${w}px;height:${h}px">
        <figcaption><b>${comboId(i, i, mode)}</b>${swatch(k)}${esc(paletteLabel(k))}</figcaption></figure>`,
    ).join('');
    return `<section class="page" style="page:p${Math.round(width)}x${Math.round(wallHeight)};width:${width}px;height:${wallHeight}px">
      <header><h1>Same palette on both areas <small>${MODE_NAME[mode].toUpperCase()}</small></h1>
      <p>Main M<i>n</i> with animation A<i>n</i>: the 30 palettes as they'd look with nothing mixed.</p></header>
      <div class="grid" style="grid-template-columns:repeat(${cols},${w}px)">${tiles}</div></section>`;
  };
  return document_(legend + MODES.map(wall).join(''));
}

async function writePdf(cdp: Cdp, html: string, file: string): Promise<void> {
  const htmlPath = join(CACHE, `${file}.html`);
  writeFileSync(htmlPath, html);
  await cdp.send('Page.navigate', { url: pathToFileURL(htmlPath).href });
  for (let i = 0; !(await cdp.evaluate(`document.readyState === 'complete' && [...document.images].every((i) => i.complete && i.naturalWidth > 0)`)); i++) {
    if (i > 300) throw new Error(`${file}: images never finished loading`);
    await sleep(100);
  }
  const pdf = await cdp.send('Page.printToPDF', { printBackground: true, preferCSSPageSize: true });
  writeFileSync(join(OUT, file), Buffer.from(pdf.data, 'base64'));
  rmSync(htmlPath);
}

async function writeSheets(withIndex: boolean): Promise<void> {
  const { cdp, stop } = await launchChrome(9339);
  try {
    await cdp.send('Page.enable');
    if (withIndex) await writePdf(cdp, indexDocument(), '00_INDEX.pdf');
    for (const m of MAINS) {
      await writePdf(cdp, mainDocument(m), pdfName(m));
      console.log(`  ${pdfName(m)}`);
    }
  } finally {
    await stop();
  }
}

// ---- Run ----------------------------------------------------------------------

mkdirSync(CACHE, { recursive: true });
const needsCapture = FORCE || MAINS.some((m) => MODES.some((mode) => !isCaptured(m, mode)));
if (needsCapture) {
  const server = await startDevServer();
  try {
    await captureAll(server.url);
  } finally {
    server.stop();
  }
}
// The index shows every palette's matched screen, so it needs all 30 mains captured.
const haveEveryMain = ALL_KEYS.every((_, i) => MODES.every((mode) => existsSync(shotPath(i, i, mode))));
if (!haveEveryMain) console.log('Skipping 00_INDEX.pdf: not every main has been captured yet.');
console.log('Writing PDFs...');
await writeSheets(haveEveryMain);
console.log(`Done: ${OUT} (${readdirSync(OUT).filter((f) => f.endsWith('.pdf')).length} PDFs)`);
process.exit(0);
