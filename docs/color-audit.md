# Color palette audit

Audit of every color token, where it's used, whether its name matches its role,
and how the pairings the CSS actually uses hold up on contrast. Done 2026-09-20 to
simplify the palette before any "more colors" beta picker, and to prepare for testing
a different palette for the animation area (BACKLOG FEAT-006).

Numbers come from `npm run audit:palette` (`scripts/auditPalette.ts`), which re-derives
them from `src/index.css` -- re-run it after any palette change instead of trusting
the tables below. `-- --strict` exits non-zero on a failing pairing, dead token or
swatch drift.

## Structure

**Since 2026-09-20 the palette has one source of truth: `src/settings/palettes.ts`.** Edit
values there and run `npm run palette`, which writes `src/palette.generated.css` (committed;
`index.css` `@import`s it). The output is plain custom properties in the same 4-block structure
as before -- verified identical to the old hand-written CSS in all 36 hue/theme/system states --
so nothing changes for the browser. `HueTheme`, the Settings > Color list and swatches
(`--accent-bright`), and saved-state validation all derive from `palettes.ts`, so adding a Color
is one entry there. `npm run audit:palette` fails if the generated file is stale or if the apricot
`theme-color`/manifest values drift from `palettes.ts`.

Apricot (the original) is the bare `:root` plus `[data-theme]` blocks; each of the other 5 hues
(`forestGreen`, `deepIndigo`, `antiqueBrass`, `burgundy`, `teal`) has 4 blocks: the
unscoped default, a `prefers-color-scheme: dark` media block, and explicit
`[data-theme='light'|'dark']` blocks. Nothing is computed from a "main color": every
value is hand-authored. (Measured in OKLCH they follow a regular pattern -- dark bg
L~.20 C~.01, dark surface L~.24, light surface L .95-.98 C~.02, dark accent L~.71
[indigo .56], light accent L .64-.84 varying **by hue**, chroma .08-.16 -- which is what
makes a generator feasible later.)

## Tokens

Refs = `var(--x)` references outside index.css (2026-09-20, after Phase 1).

| Token | Refs | Authored? | Actual roles |
|---|---|---|---|
| `--bg` | 19 | per hue x theme | page/sheet/input background; **also used as a foreground** on filled controls (Play, QueuedBadge, update banner, keypad keys, tap toast) |
| `--surface` | 6 | per hue x theme | panels, Orbit shape fill; ~= `--bg` in light (dE .03) |
| `--text-primary` | 26 | per hue x theme | text, Pendulum rod; **also used as a background** (keypad keys, update banner, tap toast) |
| `--text-secondary` | 20 | per hue x theme | secondary text, tick labels; also a fill (toggle, separator) |
| `--accent` | 27 | per hue x theme | 4 roles: fill (dial progress, thumb, dots), text/icon (Done, checkmarks, count numbers), outline (Tap, rocker, focus), Play button bg |
| `--accent-muted` | 7 | per hue x theme | control fill (Tap, rocker, Click/Drums pills, selected row), dial track |
| `--border` | 16 | per hue x theme | hairlines; **also used as a fill** (dial/slider tracks, grabber); ~= `--accent-muted` (dE .02-.035) |
| `--accent-pale` | 2 | per hue (fixed light=dark) | Box-Dots lit-box fill, Orbit ticks; == `--accent-muted` in light (dE 0-.017) |
| `--accent-bright` | 7 | per hue (fixed light=dark) | Box-Dots/Orbit active stroke, dot, cursor; **leaks into UI** via `QueuedBadge.css` |
| `--tick-major` / `--tick-minor` | 7 / 4 | **derived** (Phase 1) | `--text-primary` at 75% / 35% alpha: dial ticks, Pendulum arc, Box-Dots/Orbit outlines |
| `--neutral` | 3 | once, theme-independent | Volume fill, `MainScreen.css` border and tint |

Removed in Phase 1: `--accent2`, `--accent2-muted` (48 declarations, referenced only in
comments -- Click/Drums pills and the Volume thumb had moved to `--accent`/`--accent-muted`).
Their "Color Wheel Triad partner" pairing (apricot<->teal, forestGreen<->burgundy,
deepIndigo<->antiqueBrass, ~145-165 degrees apart) is the one idea worth keeping if the
animation palette is tested with a partner hue; it can live as a small table in TS rather
than as 48 CSS declarations.

## Hardcoded colors outside index.css

| Where | Value | Problem |
|---|---|---|
| `BPMDial.css` Tap button, `BpmStepperRow.css` rocker | `#000` | black on `--accent-muted`, which is dark brown/green/etc. in dark mode: **1.4-2.0:1** (confirmed on screen in dark mode -- rocker `-`/`+` and Tap label nearly invisible) |
| `PendulumAnimation.css` bob | `#2b2420` | "always dark" but dark on dark bg in dark mode: **1.2:1** |
| `OrbitAnimation.css` idle dot | `#4a4a4a` | dark on dark surface in dark mode: **1.8:1** |
| `pendingPulse.css` | was `rgba(255,138,61)` | apricot orange in every hue -- **fixed in Phase 1** (now `--accent-bright`) |
| scrims `rgba(20,14,8,.4)`, neutral shadows | -- | fine (Sheet, AppNamesModal) |
| debug panels, dial debug overlay | various | dev-only, leave |
| `index.html` `theme-color` meta, `vite.config.ts` manifest `theme_color`/`background_color` | apricot | static; can't follow the picked Color (meta can be updated from JS, manifest can't) |

## Contrast (6 hues x light/dark)

Bars: text 4.5:1, graphics/icons 3:1, decorative reported only. Failing pairings
(run the script for per-hue cells):

- **Dark mode, real bugs:** `#000` on `--accent-muted` 1.4-2.0 (rocker, Tap); Pendulum bob 1.2; Orbit idle dot 1.8;
  `--text-primary` on `--accent` (update-banner button) 1.9-3.7 in 6/6 dark palettes.
- **Light mode:** `--bg` on `--accent` (Play) 1.5-2.9 in 5 hues; `--bg` on `--accent-bright` (badge) 2.3-3.0;
  `--accent` as text/icon/thumb on white 1.5-2.9 (apricot, green, brass, burgundy, teal); `--accent-bright`
  stroke/dot on white/surface 2.2-2.9 (apricot, green, brass, teal).
- **Structural:** in light mode you cannot have both >=3:1 against white AND >=4.5:1 against black -- only a narrow
  luminance band (about Y .175-.30) does both -- so decide per role which one the accent must satisfy. Light-mode accents
  are light fills that carry a dark label; they are not outline-grade colors.
- Passing everywhere: `--text-primary`/`--text-secondary` on `--bg` (secondary on `--surface` marginal in 3 dark palettes),
  `--text-primary` on `--accent-muted`, ticks on bg/surface.

## Animation area (for the separate-palette experiment)

| Animation | Idle geometry | Lit / active | Shared with UI? |
|---|---|---|---|
| Box-Dots | `--tick-major` box outline, `--accent` dots | `--accent-pale` fill + `--accent-bright` stroke/dot, `--accent` halo, `--accent` count number | `--accent` |
| Orbit | `--surface` fill, `--tick-major` outline, `--accent-pale` ticks, `#4a4a4a` dots | `--accent-bright` dot + cursor, `--accent` halo + count number | `--accent` |
| Pendulum | `--text-primary` rod, `--tick-*` arc/ticks, `#2b2420` bob, `--text-secondary` count | `--accent` count number | `--accent` |

The blocker for a separate palette is that animations share `--accent` (and `--tick-*`, `--surface`, `--text-*`)
with the UI controls; only `--accent-pale`/`--accent-bright` are animation-only. Attach point for a scoped palette:
`.main-screen__animation` (`MainScreen.tsx`). Today's `:root[data-hue][data-theme]` selectors cannot apply to a subtree,
so the palettes need to become scope-able (one block per hue with `light-dark()`, needs Safari 17.5+, or CSS generated
from a single palette source).

## Done in Phase 1 (zero visual change, one noted exception)

`index.css` 315 -> 185 declarations. Verified two ways: resolved computed colors for all 14 tokens x 12 hue/theme
states in a real browser, and a cascade simulation of old (git) vs. new CSS over all 36 hue/theme/system-dark states.
Only differences: the removed `--accent2*`, and **apricot-light tick marks, which are now the text color
(43,36,32) at alpha instead of the slightly lighter hand-picked (58,47,38)** -- about 11 levels darker at 75% alpha.
Also: stale `--accent2` comments removed (`PatternControlsRow.css`, `VolumeSlider.css`), `pendingPulse.css` follows the
Color, and the audit script now guards against dead tokens and swatch drift.

**Old-iOS floor.** The app's layout CSS alone needs iOS 15.4 (`100lvh`). `color-mix()` needs Safari 16.2, so the two
places that now depend on it carry `@supports not (color: color-mix(...))` fallbacks (opaque colors): the tick tokens in
`index.css` (without it the dial ticks vanish on iOS 15 -- `stroke: var(--tick-major)` goes invalid at use time) and the
`pending-pulse` keyframes. Not tested on a real iOS 15 device.

**But the build's own target is higher.** Vite's default `build.target` (`baseline-widely-available`) includes Safari
16.4, and `vite.config.ts` doesn't override it, so shipped JS is not lowered for iOS 15 and Lightningcss (Vite's CSS
minifier) rewrites CSS newer than Safari 16.4 (it adds inert `--lightningcss-light/-dark` properties beside every
`color-scheme` in the built CSS). Until someone runs the built app on an iOS 15 device, treat the real floor as
**iOS 16.4** (iPhone 8 and newer) -- which makes the two `color-mix` fallbacks above harmless insurance rather than
requirements. To support iOS 15 on purpose, lower `build.target` and test on a device.

## Planned next (not done)

2. Role-based names where missing/ambiguous: `--on-accent`, `--accent-strong` (already inline as
   `color-mix(accent 80%, black)` in `BPMDial.css`), `--inverse-bg`/`--inverse-fg`, `--highlight`(=accent-bright),
   `--highlight-soft`(=accent-pale), `--hairline`; fix the fill-vs-text misuses.
3. Contrast fixes (visible, needs eyes): dark-mode `#000` labels, bob and idle dot -> theme-aware tokens; Play/badge labels.
4. Animation palette: `--anim-*` role tokens defaulting to today's tokens, scope-able palettes, dev-only
   Settings > Advanced "Animation Color".
5. Deferred: beta More-Colors picker and Surprise Me (the palette source + generator now exist; a hue-only generator of new palettes is the remaining piece).

Decided: the 4-block duplication is removed by generating the CSS from `palettes.ts` (done), not by `light-dark()`.
Still open: contrast bar per role; whether to rename everything or only the ambiguous tokens; the real iOS floor (above).
