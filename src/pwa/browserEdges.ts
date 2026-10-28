import { useEffect, useState } from 'react';

// TEMPORARY look test (2026-10-27): the website's edges a little darker than
// the app, so Safari's status bar (top) and toolbar (bottom) stop looking like
// part of the app -- the Home Screen version keeps one color edge to edge.
// Picked on a phone from the Debug Overlay's Edges page; remove the losers
// (and this module's storage) once one is chosen.
//
// Where Safari gets the colors (unverified until the device test):
// - Top, Safari 26: sampled from the top edge of the page (theme-color is no
//   longer used). Safari 16.4-18: the theme-color meta, set here too.
// - Bottom: the page's backdrop (body's background) around and behind the
//   toolbar -- the page itself ends above it (--app-height is 100svh in a
//   browser tab), and .main-screen keeps --bg.
// CSS: the data-browser-edge-* rules in index.css.

export type EdgeTop = 'off' | 'band' | 'row';
export type EdgeShade = 'slight' | 'more';

export interface BrowserEdges {
  // band: a strip at the very top of the page (the safe area plus 8px); row:
  // the band plus the whole top row (logo, Visual pill, gear).
  top: EdgeTop;
  bottom: boolean;
  shade: EdgeShade;
}

// How much black is mixed into --bg (index.css's --browser-edge-mix).
export const SHADE_MIX: Record<EdgeShade, number> = { slight: 0.08, more: 0.16 };

const DEFAULT_EDGES: BrowserEdges = { top: 'band', bottom: true, shade: 'slight' };
const STORAGE_KEY = 'easytiger.browserEdges';

function loadEdges(): BrowserEdges {
  try {
    const p = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Partial<BrowserEdges> | null;
    if (!p) return DEFAULT_EDGES;
    return {
      top: p.top === 'off' || p.top === 'band' || p.top === 'row' ? p.top : DEFAULT_EDGES.top,
      bottom: typeof p.bottom === 'boolean' ? p.bottom : DEFAULT_EDGES.bottom,
      shade: p.shade === 'slight' || p.shade === 'more' ? p.shade : DEFAULT_EDGES.shade,
    };
  } catch {
    return DEFAULT_EDGES;
  }
}

function saveEdges(edges: BrowserEdges) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(edges));
  } catch {
    // Private mode etc.: the test just doesn't survive a reload.
  }
}

// --bg as rendered, darkened the way index.css's color-mix() does it (mixing
// with black in sRGB scales each channel), for the theme-color meta.
function edgeColor(mix: number): string | null {
  const probe = document.createElement('div');
  probe.style.cssText = 'position:absolute;width:0;height:0;background:var(--bg)';
  document.body.appendChild(probe);
  const bg = getComputedStyle(probe).backgroundColor;
  probe.remove();
  const m = /rgba?\((\d+),\s*(\d+),\s*(\d+)/.exec(bg);
  if (!m) return null;
  const [r, g, b] = [m[1], m[2], m[3]].map((c) => Math.round(Number(c) * (1 - mix)));
  return `rgb(${r}, ${g}, ${b})`;
}

// Applies the edges on the website (`enabled`); `look` is anything that
// changes --bg (theme, Color, Darken), to recolor the theme-color meta.
export function useBrowserEdges(enabled: boolean, look: string) {
  const [edges, setEdgesState] = useState(loadEdges);

  function setEdges(next: BrowserEdges) {
    setEdgesState(next);
    saveEdges(next);
  }

  useEffect(() => {
    if (!enabled) return;
    const root = document.documentElement.dataset;
    if (edges.top !== 'off') root.browserEdgeTop = edges.top;
    if (edges.bottom) root.browserEdgeBottom = '';
    root.browserEdgeShade = edges.shade;
    // Safari 16.4-18's top: the theme-color metas (index.html has a light
    // and a dark one), put back as they were afterwards.
    const metas = [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')];
    const original = metas.map((meta) => meta.content);
    const color = edges.top !== 'off' ? edgeColor(SHADE_MIX[edges.shade]) : null;
    if (color) metas.forEach((meta) => (meta.content = color));
    return () => {
      delete root.browserEdgeTop;
      delete root.browserEdgeBottom;
      delete root.browserEdgeShade;
      metas.forEach((meta, i) => (meta.content = original[i]));
    };
  }, [enabled, edges, look]);

  return [edges, setEdges] as const;
}
