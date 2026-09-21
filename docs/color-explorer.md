# Color Explorer (temporary beta feature)

Started 2026-09-21. A way for the developer and a few technical beta testers to page through many
Color combinations quickly, vote on them, and send the votes back -- while making it impossible to
land on anything that breaks the readability rules in `docs/color-audit.md`. It exists to help decide
the final Colors (BACKLOG FEAT-001); when that's decided, delete it (see "Removing it").

## The model

The **main area** (the page) and the **animation area** are two separate color areas. Each runs one
palette, and they can be the same or different (`hueTheme` + `animationHue` in app state; the
animation area's `--anim-*` tokens come from its own palette, `--bg` always from the main one).

**30 palettes:** the 6 hand-tuned Classics (`palettes.ts`) plus 24 generated ones
(`settings/explorerPalettes.ts`): 12 hues at 30-degree steps of OKLCH hue x 2 vividness levels
(Soft = the Classics' chroma, Rich = ~1.5x). Keys look like `h165-rich`; labels like "Emerald Rich".
Testers **pick from this finite set; they never create colors** -- so every combination can be
checked ahead of time, and a vote always means the same thing.

**The unit of a vote is what the tester sees:** main palette + animation palette + Light or Dark
(`apricot|teal|D`). Light and Dark are separate votes. Votes: 👍 / 😐 / 👎; tapping the cast vote
again clears it.

## Readability is enforced, not hoped for

- `src/settings/paletteChecks.ts` is the rules as code: `PAIRS` (every fg/bg pairing the CSS uses,
  tiers text 4.5:1 / graphic 3:1 / decor) and a token model that resolves them for any (main,
  animation, mode). The animation area's `--anim-*` are resolved from the animation palette, everything
  else (including the `--bg` the animation sits on) from the main one, so cross pairings are checked.
- **Decor pairings** (lit-beat highlight, fill-grade accent, ...) have no fixed bar -- see
  color-audit.md "Held to no bar, on purpose" -- but no combination may be *worse than the faintest
  combination the shipped Classics can already make* (`decorFloors()`: the minimum over all 6 x 6 x
  Light/Dark). So the explorer can't show something more washed out than today's app.
- The generator **fits** each generated palette to those rules (nudges OKLCH lightness, same hue and
  chroma, until the failing pairing clears its bar). The tokens derived from the authored colors
  (`--accent-text`, `--on-accent`, ...) come from `paletteDerive.ts`, the same code the Classics use.
- `npm run audit:palette` enumerates **every** combination (30 x 30 x 2 = 1800) and `--strict`
  fails if any is below a bar. It also checks the TS token model against the *real cascaded CSS*
  (so the model can't drift from what components see).
- At runtime the deck only draws combinations that pass `isReadable()` in **both** modes, and refuses
  to show a picked one that doesn't -- belt and braces for a palette retuned without re-running the audit.
- Fixed a gap along the way: the audit previously only checked each palette against itself, not the
  mixed pairings Settings > Animation Color already allowed.

## Using it (testers)

Settings > Advanced > **Color Explorer (beta)** (also at the bottom of Settings > Color).
Settings closes and a strip appears over the bottom of the live app, so the metronome keeps running
and both areas stay visible:

- Chips show the Main / Animation palette; the lock on each **pins it while the other shuffles**.
  Tap a chip (or ⋯) for the options sheet.
- ◀ / ▶ step through history / draw the next combination; 👎 😐 👍 vote (then auto-advance, on by
  default); the last button cycles Auto / Light / Dark (votes are recorded for the mode you're seeing).
- Options sheet: Light/Dark/System, **Show** (Same on both = first pass, 30 per mode; Different on
  each = pairs), **Draw from** (All colors, or only palettes you gave a same-on-both 👍/😐), pick any
  palette from a list, **Use this combination** (keeps it as your real Color + Animation Color),
  **Share votes…** (share sheet; falls back to copying), Copy votes, Reset votes, Close.
- While it's open the combination is a **preview**: your saved Color / Animation Color / Theme are
  untouched and come back on Close. Only "Use this combination" changes them.
- Suggested flow: same-on-both in Light (30), flip to Dark and repeat, then Different-on-each with
  "Draw from: my picks".

The deck is **uniformly random** over what's left (unseen first), deliberately not weighted by what a
tester liked -- that would bias the vote data. Only the tester's own explicit settings steer it.

## Getting the votes back

No backend. **Share votes…** hands a plain-text block to the iOS share sheet (Messages, Mail, Notes,
...):

```
M4T-COLOR-VOTES v1
id: k3j9x2                 anonymous random id, made once per install (dedupes re-shares)
build: <sha>
device: <userAgent>
exported: <ISO time>
using: apricot|teal|system   what they are actually running (Color|Animation Color|Theme)
votes: 37
apricot|apricot|L|+          main|animation|Light or Dark|+ up, = meh, - down
```

Save the blocks to files (or `pbpaste`) and run `node scripts/tallyVotes.ts votes-*.txt`: it keeps each
tester's latest export and prints palettes ranked for same-on-both (Light and Dark separately), main
and animation effects, and best/worst mixed combinations. If the group outgrows copy-paste, a tiny
endpoint is the upgrade path.

## Where things live

| | |
|---|---|
| `src/settings/explorerPalettes.ts` | the recipe, the fit, `ALL_PALETTES`, keys, labels, partner |
| `src/settings/paletteChecks.ts`, `paletteDerive.ts`, `colorMath.ts` | rules, derived tokens, color math (shared with `scripts/`) |
| `src/palette.generated.css` | all 30 palettes as plain CSS (`npm run palette`) |
| `src/colorExplorer/` | `explorerState` (own localStorage key `m4teachers.colorExplorer.v1`), `deck`, `voteExport`, `useColorExplorer`, strip + options sheet |
| `scripts/tallyVotes.ts` | the tally |
| `scripts/colorSheets.ts` | `npm run sheets`: the offline PDFs (see above) |

Everything is static CSS from the same generator as the Classics (no runtime style injection), so it
works offline and is audited against the real cascade. `HueTheme` now includes explorer keys (a kept
one is valid saved state); a key that no longer exists falls back to Apricot like any unknown value.
Settings > Color still lists only the Classics, plus the kept explorer palette on top when one is active.

## Offline color sheets

`npm run sheets` renders the combinations to PDFs (into `color-sheets/`, git-ignored) for looking at on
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
voting in the explorer on the device that matters. The PDFs carry no color profile, so each display shows
them its own way, which is the point of comparing them.

## Not verified yet

On a real iPhone/iOS 16.x: the strip's layout and thumb reach at 390pt, the share sheet
(`navigator.share` from the tap), and how the Rich palettes look. Note the dev-tab caveats in
CLAUDE.md: `setTimeout` is throttled in the automated tab, so the 220ms auto-advance takes ~1s there.

## Removing it

Delete `src/colorExplorer/`, `scripts/tallyVotes.ts`, `scripts/colorSheets.ts` (and its `sheets` npm script), the two Settings buttons and `onOpenColorExplorer`
prop, the explorer bits in `MainScreen.tsx`, and (if not keeping any generated palette) the generated
part of `explorerPalettes.ts`. **To promote a winner** to a permanent, hand-tunable Color:
`npm run palette -- --print h165-rich` prints it as a `palettes.ts` entry; paste it, add a
`PARTNER_HUE` row, run `npm run palette`.
