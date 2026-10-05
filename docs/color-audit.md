# Color palette: audit, structure and decisions

Started 2026-09-20 as an audit of every color token (where it's used, whether its name
matches its role, how the pairings hold up on contrast), to simplify the palette before any
"more colors" beta picker and to let the animation area run a different palette (BACKLOG
FEAT-006). This doc records what was found, what was changed, and why.

> **2026-10-04:** the Classics (`PALETTES`, `PARTNER_HUE`) are gone; every Color is now generated in
> `explorerPalettes.ts` (5 hues x Soft/Rich), the default is Violet Rich, and the decor floors are frozen
> constants. See `docs/color-candidates.md`. The structure below otherwise still holds.

**Numbers in this doc are a snapshot; `npm run audit:palette` regenerates the real ones**
(contrast for every pairing the CSS uses, dead tokens, single-source-of-truth checks,
stray hardcoded colors). `-- --strict` exits non-zero on a failure.

## How the palette is built

```
src/settings/palettes.ts        <- the ONE place a Color is defined (edit this)
        |  npm run palette      (scripts/generatePalette.ts; derives the contrast-bound tokens)
        v
src/palette.generated.css       <- committed; plain custom properties, 4 blocks per Color
        |  @import
        v
src/index.css                   <- aliases and derived tokens (--tick-*, --anim-*, --inverse-*, --track, --neutral)
        v
component CSS                   <- only reads role tokens
```

- The generated CSS is plain custom properties in the original 4-block structure (unscoped
  default, `prefers-color-scheme: dark`, explicit `[data-theme='light'|'dark']`), verified
  identical to the previous hand-written CSS. It deliberately avoids `light-dark()`; the
  browser floor is iOS/Safari 16.4 (CLAUDE.md).
- `HueTheme`, the Settings > Color list and swatches (`--highlight`), and saved-state
  validation derive from `palettes.ts`. Adding a Color = one entry in `PALETTES` and one in
  `PARTNER_HUE`, then `npm run palette`.
- `npm run audit:palette` fails if the generated file is stale, if a Color is missing from
  `PARTNER_HUE`, if the apricot `theme-color` / manifest values drift from `palettes.ts`, or if an
  animation stylesheet reads anything but `--anim-*` colors.
- Nothing is computed from a single "main color": the authored values are hand-tuned. (In
  OKLCH they follow a pattern -- dark bg L~.20 C~.01, dark surface L~.24, light surface
  L .95-.98 C~.02, dark accent L~.71, light accent L .64-.84 varying **by hue**, chroma .08-.16 --
  which is what would make a hue-only generator of new Colors feasible later.)

## Color Explorer additions (2026-09-21)

The readability pairings (`PAIRS`) and the derived-token code now live in `src/settings/paletteChecks.ts`
and `paletteDerive.ts` (moved out of the scripts so the app can share them), with `colorMath.ts` beside
them. `audit:palette` additionally (5) checks that model against the cascaded CSS and (6) enumerates every
main x animation x Light/Dark combination of the 30 palettes; the 'decor' tier now has a floor (never fainter
than the faintest combination the 6 Classics can already make). See `docs/color-candidates.md`.

## Token reference

**Authored** (per Color, Light and Dark unless noted): `--bg`, `--surface`, `--text-primary`,
`--text-secondary`, `--accent` (fills and strokes: dial arc/thumb, dots, Play fill, Tap/rocker
outlines), `--accent-muted` (control fill: Tap, rocker, Click/Drums pills, selected rows), `--border`
(hairlines). Same in Light and Dark within a Color: `--highlight`, `--highlight-soft` (the Box-Dots/
Orbit "VU-meter glow"; `--highlight` is also the queued-change badge, the pulse, and the Settings swatch).

**Derived by the generator** to meet a contrast bar against the authored colors (same hue and chroma;
only OKLCH lightness moves, so a pastel orange becomes a burnt orange rather than brown):
- `--accent-text` -- the accent as ink, for text and icons on bg / surface / accent-muted (Done, slider
  values, the dial's "BPM" label, chevrons, checkmarks). Light apricot: `#f4a361` -> `#9e5602`. In Dark
  it's usually the accent itself.
- `--on-accent` / `--on-highlight` -- the label on an accent / highlight fill (Play, update Reload,
  queued badge): this Color's dark ink, else white, else black, whichever clears 4.5:1.
- `--inverse-accent` -- an accent link that stays legible on an inverse surface (the Tap toast's Undo).

**Page tint (2026-09-24):** in Light, the generated `--bg` is the authored white with 8% of the Color's accent mixed in (`PAGE_TINT` in `paletteDerive.ts`), so every derived token and audit pair is solved against the page as it looks; `--paper` is the untinted authored bg, which the animation area sits on. Dark is unchanged (`--bg` = `--paper`). `--neutral` moved to `#8e8e8e` to keep 3:1 on the tinted pages.

**Aliases in `index.css`:** `--inverse-bg`/`--inverse-fg` (= `--text-primary`/`--bg`: banner,
toasts; the BPM Keypad's ✓ moved to `--accent`/`--on-accent` 2026-09-22), `--track` (= `--border`: empty slider track, inactive page dots, sheet grabber),
`--tick-major`/`--tick-minor` (`color-mix` of `--text-primary` at 75%/35%), `--neutral` (`#8e8e8e`, the
lightest grey that clears 3:1 on white; Volume fill), and the animation roles below.

**Removed:** `--accent2`/`--accent2-muted` (48 declarations, referenced only in comments), and the
hand-copied swatch list in `theme.ts`. Renamed: `--accent-pale` -> `--highlight-soft`,
`--accent-bright` -> `--highlight`.

## Animation palette

The animations read only role tokens (`--anim-*`, defined in `index.css`); today each aliases a UI token:

| Role | Aliases | Used for |
|---|---|---|
| `--anim-bg` | `--accent` `--anim-bg-tint` into `--paper` (Dark 8%, Light 4%), but re-pointed to the page's `--bg` on the animation frame since the area has no box (2026-09-28) | the animation area's background. The audit and `--downbeat-text` solve against a deeper Light tint (14%, `CHECKED_TINT_LIGHT` in `paletteDerive.ts`), a conservative bar |
| `--anim-line` | `--tick-major` | idle outlines: box, shape, arc, end ticks |
| `--anim-line-faint` | `--tick-minor` | Pendulum sub-ticks |
| `--anim-fill` | `--accent` `--anim-fill-tint` into `--paper` (Dark 15%; Light 15 / 18 / 22 / 27%, a step above that option's bg) | Orbit shape fill, the Pendulum's case (stronger than `--anim-bg`) |
| `--anim-marker` | `--text-primary` | Pendulum rod + bob, Orbit idle dots (quiet ink, never an accent) |
| `--anim-mark` | `--accent` | idle beat dots and halos, Orbit subdivision dots |
| `--anim-on` | `--highlight` | the lit beat: stroke, dot, cursor |
| `--anim-on-soft` | `--highlight-soft` | lit-box fill |
| `--anim-count` | `--accent-text` | the current count number |
| `--anim-downbeat` | `--downbeat` (generated: `--highlight` rotated ±40° in OKLCH, an analogous hue, away from olive) | count position 1: lit box stroke/dot, box 1 outline, Orbit vertex 1 and cursor on beat 1 |
| `--anim-downbeat-soft` | `--downbeat-soft` (`--highlight-soft` rotated the same) | lit box 1 fill |
| `--anim-on-wash` / `--anim-downbeat-wash` | `--anim-on` / `--anim-downbeat` at 30% | the Pendulum's progress wedge over its face (a translucent wash; the solid `-soft` fills were ~1.1:1 on the face) |
| `--anim-count-downbeat` | `--downbeat-text` (generated, solved to 4.7:1 on the animation backgrounds) | the "1" count number |

**Settings > Color > Separate Animation Area Color** (off by default) sets `data-anim-hue` on
`.main-screen__animation-frame` to the Animation area's Color; off, the attribute is absent and the
animations follow the page's Color. (Until 2026-09-23 this was Settings > Advanced > Animations > Animation
Color -- Match, Partner or any Color; a saved Partner carries over as the partner Color with the switch on,
`normalizeAnimationHue` in `appState.ts`.) The generated CSS ends with `[data-anim-hue='<hue>']` blocks that
re-declare only the colors the animations use (`--surface`, `--text-*`, `--accent`, `--accent-text`,
`--highlight*`) -- not `--bg`/`--border`, so the frame and page chrome keep the page's Color. Because a
`var()` inside a custom property resolves on the element that declares it, the derived tokens (`--tick-*`,
`--anim-*`) are declared on both `:root` and `[data-anim-hue]` so they re-resolve against the scoped colors.
The switch and the animation's Color persist (`separateAnimationHue`, `animationHue` in app state); they're
main settings, so Advanced > Restore Defaults leaves them alone.

To try a *different* animation palette idea (e.g. the BACKLOG "BPM color + Click color" blend), re-point
the `--anim-*` aliases; nothing else in the animation stylesheets needs to change.

## Contrast

Bars: **text 4.5:1**, **icons/graphics 3:1**, decorative reported only. After the changes below the audit
reports **0 failing cells** across 6 Colors x Light/Dark (it was 81 of 276 before this work, mostly the
Dark-mode and pastel-Light-accent cases).

Held to **no bar, on purpose** (listed as `info` in the audit):
- `--accent` as a fill/stroke on the page (dial arc and thumb, dots, Volume thumb, Play fill, Tap/rocker
  outlines): 1.5-2.9:1 on white for the pastel Light accents. The value is also carried by a number, a
  position or a label, so color is not the only cue, and deepening them would change the app's signature
  look. Text and icons use `--accent-text` instead.
- `--anim-on` (the lit beat's stroke/dot, 2.2-2.9:1 on white in 4 Colors): the lit state is also signalled by
  the box fill and a thicker stroke.
- Tracks, faint ticks, the idle dot inside a lit box.
Structural note: in Light you cannot have both >=3:1 against white AND >=4.5:1 against black except in a
narrow luminance band (about Y .175-.30), which is why the accent is split into a fill role and an ink role.

## What changed visibly (review on a device)

1. **Dark mode: Tap label, rocker -/+ icons, Pendulum bob, Orbit idle dots.** They were hardcoded near-black
   (1.2-2.0:1 on the dark fills, confirmed nearly invisible on screen); they now follow the theme
   (`--text-primary` / `--anim-marker`). In Light they are a hue-tinted near-black instead of `#000` /
   `#2b2420` / `#4a4a4a`.
2. **Accent as text/icon is deeper in Light** (`--accent-text`): Done, slider values, "BPM" label, chevrons in
   the Click/Count/Sub pills, checkmarks, count numbers in the animations.
3. **Play label** is dark ink (or white/black per Color) instead of `--bg` (white) on the pastel fill; same
   idea for the queued badge and the update Reload button; the Tap toast's Undo link now reads in Dark.
4. **Dark `--text-secondary`** nudged lighter for Apricot, Deep Indigo and Burgundy (1.5-5%), to reach 4.5:1
   on `--surface`. **`--neutral`** `#9a9a9a` -> `#949494`.
5. **Apricot Light ticks** are the text color (43,36,32) at alpha instead of the hand-picked (58,47,38):
   about 11 levels darker at 75%.
6. **The queued-change pulse** follows the picked Color instead of always being apricot orange.

## Browser floor: iOS/Safari 16.4

Decided 2026-09-20 (CLAUDE.md). `build.target` in `vite.config.ts` is pinned to it. `color-mix()` (16.2) is
inside the floor. Lightningcss rewrites CSS newer than the target at build time (it adds inert
`--lightningcss-*` properties beside every `color-scheme`); nothing polyfills newer JS APIs. Not yet
verified on a real iOS 16.x device.

## Still hardcoded outside the palette

Scrims `rgba(20,14,8,.4)` and neutral shadows (fine); dev-only debug panels and the dial debug overlay;
`index.html` `theme-color` and the manifest `theme_color`/`background_color` (apricot, static -- they can't
follow the picked Color; the audit checks they still match `palettes.ts`).

## Not done

- Choosing the final Colors. For now Settings > Color lists all 30 candidates (`docs/color-candidates.md`);
  the Color Explorer beta (voting, share-back) was removed 2026-09-23.
- Real-device check of the changes above (especially Dark-mode legibility and the deeper Light accent ink),
  and of iOS 16.x.
