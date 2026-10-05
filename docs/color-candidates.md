# Color candidates (Settings > Color)

> **2026-10-04: cut to 5 hues x Soft/Rich = 10.** Rose, Emerald, Sky, Violet and Magenta stayed (their
> values unchanged); the other 7 hues and the 6 Classics were removed. The picker is now a **Rich Colors**
> switch plus an Animation Area row and a Main Area row of 5 swatches, always shown together (saved as
> `mainColor` / `animationColor` / `colorVividness`; defaults Violet / Rose / Rich). Saved Colors map to the
> nearest kept hue (`legacyColor` in `theme.ts`; Apricot, the old default, takes the new defaults). The
> decor floors were frozen as `DECOR_FLOORS` in `paletteChecks.ts`. The rest of this doc describes the
> 30-palette period and is kept for its history; the readability rules and the offline sheets still apply.

Settings > Color lists **30 palettes**: the 6 hand-tuned Classics (`palettes.ts`) plus 24 generated
ones (`settings/explorerPalettes.ts`): 12 hues at 30-degree steps of OKLCH hue x 2 vividness levels
(Soft = the Classics' chroma, Rich = ~1.5x). Keys look like `h165-rich`; labels like "Emerald Rich".
They're all kept available while the final Colors are chosen (BACKLOG FEAT-001).

This started 2026-09-21 as the **Color Explorer**, a beta feature for paging through combinations,
voting on them and sharing the votes back. On 2026-09-23 the voting, the strip, the deck and
`scripts/tallyVotes.ts` were removed and it became the regular picker described here.

## The picker

The **main area** (the page) and the **animation area** are two separate color areas. Settings > Color:

- **Separate Animation Area Color** (off by default, `separateAnimationHue`). Off: one picker,
  "Main area", sets both areas. On: an "Animation area" button appears above it (the order they
  are on screen), and the animation area runs `animationHue`.
- The area buttons ("Main area: Apricot") pick which area the swatch grid below sets; the name
  shows there since swatches are unlabeled (desktop also gets it on hover). The grid is all 30
  in three sections, 6 across (`HUE_GROUPS` in `theme.ts`): Classic (sorted by hue), Soft and
  Rich (the same 12 hues in wheel order, so a hue sits in the same spot in both).
- `animationHue` is kept while the toggle is off, so turning it back on restores the last pick.
- Saved state from before (`animationHue` of `'match'`/`'partner'`/a key, set in the old Settings >
  Advanced > Animations > Animation Color, now removed) carries over as the same look
  (`normalizeAnimationHue` in `appState.ts`). The animation area's Color is no longer reset by
  Advanced > Restore Defaults.

The animation area's `--anim-*` tokens come from its own palette via `data-anim-hue` on
`.main-screen__animation-frame`; `--bg` always comes from the main one.

## Readability is enforced, not hoped for

- `src/settings/paletteChecks.ts` is the rules as code: `PAIRS` (every fg/bg pairing the CSS uses,
  tiers text 4.5:1 / graphic 3:1 / decor) and a token model that resolves them for any (main,
  animation, mode). The animation area's `--anim-*` are resolved from the animation palette, everything
  else (including the `--bg` the animation sits on) from the main one, so cross pairings are checked.
- **Decor pairings** (lit-beat highlight, fill-grade accent, ...) have no fixed bar -- see
  color-audit.md "Held to no bar, on purpose" -- but no combination may be *worse than the faintest
  combination the shipped Classics can already make* (`decorFloors()`: the minimum over all 6 x 6 x
  Light/Dark). So no combination is more washed out than the Classics could already make.
- The generator **fits** each generated palette to those rules (nudges OKLCH lightness, same hue and
  chroma, until the failing pairing clears its bar). The tokens derived from the authored colors
  (`--accent-text`, `--on-accent`, ...) come from `paletteDerive.ts`, the same code the Classics use.
- `npm run audit:palette` enumerates **every** combination (30 x 30 x 2 = 1800) and `--strict`
  fails if any is below a bar. It also checks the TS token model against the *real cascaded CSS*
  (so the model can't drift from what components see).
- There is **no runtime gate**: the picker offers every combination, so `--strict` must report 0 below a
  bar (it did for all 1800 on 2026-09-23) whenever a palette or the recipe changes.
- Fixed a gap along the way: the audit previously only checked each palette against itself, not the
  mixed pairings a separate animation Color already allowed.

## Where things live

| | |
|---|---|
| `src/settings/explorerPalettes.ts` | the recipe, the fit, `ALL_PALETTES`, keys, labels, partner |
| `src/settings/paletteChecks.ts`, `paletteDerive.ts`, `colorMath.ts` | rules, derived tokens, color math (shared with `scripts/`) |
| `src/palette.generated.css` | all 30 palettes as plain CSS (`npm run palette`) |
| `src/settings/theme.ts` | `HueTheme`, `HUE_OPTIONS` (the list) |
| `scripts/colorSheets.ts` | `npm run sheets`: the offline PDFs (below) |

Everything is static CSS from the same generator as the Classics (no runtime style injection), so it
works offline and is audited against the real cascade. A saved key that no longer exists falls back to
Apricot like any unknown value.

## Offline color sheets

`npm run sheets` renders every combination to PDFs (into `color-sheets/`, git-ignored) for looking at on
other monitors and devices without the app: one PDF per **main** palette (`M24_emerald-rich.pdf`) holding
an overview page for Light and for Dark (that main with each of the 30 animation palettes, cropped to the
animation area) followed by one phone-sized page per combination, plus `00_INDEX.pdf` (the legend and the
30 same-on-both screens). About 6 MB each, 190 MB in all.

Every combination has a code, `M<main>-A<animation>-<L|D>` (`M24-A12-L` = Emerald Rich main, Emerald Soft
animation, Light); the numbers follow `ALL_KEYS` order, listed in the index. The screens are the real app
(dev server, headless Chrome at 390x844 @2x): Count 3, Sub @2, Box-Dots, playing, then frozen on beat 2 /
first subdivision by suspending the AudioContext (the animation reads the audio clock). The animation
palette is swapped through `data-anim-hue`; the script checks each shot's `data-hue`, theme, active box
and `--anim-on` against its label, and the computed colors were confirmed identical to a fresh load with
that animation palette saved in Settings. Screenshots are cached in `color-sheets/.cache`
(`--force` redoes them; `--only h165-rich,apricot` limits the mains). Needs Google Chrome (`CHROME_PATH`).

Limits: a still can't show motion (the halo fade, the beat-to-beat change), and it is not a substitute for
looking on the device that matters. The PDFs carry no color profile, so each display shows
them its own way, which is the point of comparing them.

## Narrowing it down later

**To promote a candidate** to a permanent, hand-tunable Color: `npm run palette -- --print h165-rich`
prints it as a `palettes.ts` entry; paste it, add a `PARTNER_HUE` row, run `npm run palette`. To drop
the generated set, remove the generated part of `explorerPalettes.ts` (saved picks of a removed key fall
back to Apricot).

## Not verified yet

On a real iPhone: the Color page's layout at 390pt, and how the Rich palettes look.
