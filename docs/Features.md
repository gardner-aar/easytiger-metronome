# Features (m4teachers)

## BPM and MM Values
BPM range of this app is 40-240 inclusive, just integers.
Some of these are special MM (Maelzel's Metronome) values from old mechnical metronomes. 
I've extended these from 208-240 going by 8s. Here is the full set of MM values for this app:
40	42	44	46	48	50	52	54	56	58	60
63	66	69	72	76	80	84	88	92	96	100
104	108	112	116	120	126	132	138	144	152	160	
168	176	184	192	200	208	216	224	232	240

## Main Screen
Areas from top to bottom:
- **Header row** -- the app name (tap cycles the names in `docs/app-name-candidates.md`, baked in at build time; swipe left checks for updates -- the same as the R key, so it reloads instead when the new-version banner is showing), plus a "? Shortcuts" chip on the right where a keyboard is likely (see Keyboard Shortcuts). A thin line under it in the Main area's soft ink (`--text-secondary`; chosen 2026-09-28 from a picker that also had Off, Ink, Border, Accent and Highlight) separates it from the Animation Area. The name is in the BPM font.
- **Animation Area** -- most of the top half; swipe (or A / the left-right arrows / H-L on a keyboard) to change animation.
- **Pattern row** -- Click/Drums, then Count and Sub (Click mode) or the Groove (Drums mode). See below.
- **Dial cluster** -- the BPM row (BPM number, the -/+ pill, Start/Stop; Settings > Button Layout puts Start/Stop on the left or right) above the BPM Dial, with the Tap button in the dial's center.
- **Footer row** -- the volume button and the Settings (gear) button, under Click and Sub.

### Layout: phone landscape and desktop (2026-09-24)
- **Phone landscape** (landscape and at most 500px tall, so iPads keep the portrait layout): two columns. The dial cluster (BPM row, dial, Tap) gets its own column on the dominant-hand side -- the same side as Start/Stop in Settings > Button Layout, so right-handed puts it on the right, under the holding hand's thumb. Header, Animation Area, Pattern row and Footer row stack on the other side. It's CSS grid areas only (`MainScreen.css`); the DOM and Tab order are the same as portrait. The dial is sized by the screen's height (`--dial-width`, `index.css`), which still comes out at the full 320px on current phones. Left/right safe areas are padded, since the notch can be on either side. Sheets become a near-full-height panel. Settings is centered (it isn't used mid-performance, so both hands are fine, and a panel off to one side felt odd). The BPM Keypad, a real-time control, sits over the dial column on the dominant-hand side, puts its display and hint beside the key grid (48px keys), and skips its line-up-with-the-BPM-number spacer. The Click/Count/Sub/Groove lists (`InlinePicker`) open above their button instead of below it (there's no room below), with shorter rows (~38px) than portrait; a list too tall for the room above starts near the top of the screen and extends down over its button (then the button can't close it, but a row or a tap outside still does). Opening beside the button, toward the dominant hand, was tried first the same day and felt nonstandard.
- **Desktop browser** (mouse/trackpad, window at least 600x600): the app is a phone-sized card (480px wide, up to 900px tall, rounded, shadow and hairline) centered on a surround that's darker than the app in both themes (`--surround`, derived from each Color: a muted darker tint in Light, near-black in Dark). An inverted (light) surround in Dark mode was considered and rejected: on a laptop it's most of the screen, a big bright field in a dim room. The card clips and contains fixed-position children, so sheets and their backdrop open inside it; the update banner and toast line up with its top and width (was BUG-004). A Portrait/Landscape choice for the desktop card is a possible later step.
- Both confirmed on real devices 2026-09-24 (desktop browser; iPhone: rotation while playing, the notch side, the Keypad and pattern lists in landscape). Not yet checked: iOS 16.x, Android.

## Pattern Row (Click / Drums)
Three buttons under the Animation Area, each opening a small list anchored below it (`PatternControlsRow.tsx`, `InlinePicker` + `SelectList`); picking a row applies it and closes the list. These replaced the Click Config and Drums Config sheets on 2026-09-13.
- **Click / Drums** -- the sound mode.
- **Click mode:** **Count** (`-`, 2, 3, 4; `-` is off: no accent, every beat alike) and **Sub** (`@-`, `@2`, `@2s`, `@3`, `@4`, `@4s` -- the `s` options are swing, which only applies to 2 and 4, so swing is part of this list rather than a separate toggle).
- **Drums mode:** one wider **Groove** button in place of Count and Sub (Drum Grooves below).
- Changes made while playing are queued to land on the beat (docs/spec-transitions.md): the button shows a fill sweeping across it for as long as the wait takes, and in an open list the pending row pulses.
- Keyboard: D, C, S, G (Shift reverses) -- see Keyboard Shortcuts.

## Click Sound
Chosen in Settings > Click Sound, from a list of pre-defined Click-Kits (a Click-Kit is the set of three sounds -- accent, beat, subdivision -- behind one choice; the UI calls it a "Click Sound"). Tapping a row previews it -- always the same fixed pattern (Count 3, Subdivision 2, 88 BPM, two bars) regardless of the current Count/Subdivision/BPM, so the accent, beat and subdivision sounds are always heard and sounds can be compared like for like (previews only play while the metronome is stopped). Currently: Synth 1 (clean sine, the original click), Synth 2 (a more cutting synth for loud rooms: two inharmonic square waves through a band-pass plus a brief, low noise burst), Wood and Metal (WAV samples, three per kit). Sample kits load once at startup and fall back to Synth 1 if they can't. Sample tails ring out naturally and are never cut short (including on Stop). To add or re-tune a kit, export the raw WAVs into samples-src/ and run `npm run samples`; see src/audio/clickKits.ts and scripts/processSamples.ts. Keyboard: W cycles it (Click mode), with a toast.
At the bottom of the Click Sound page is a **Filter** slider ("Darken", -3 to 0 where 0 is off): the click sounds are authored bright and clear, and this softens the high end of everything the metronome plays -- clicks and drum grooves, but not Tap Tempo's ping -- for a speaker, room or headphones where that is too harsh. It only cuts (a high shelf at 3 kHz, up to -12 dB), so it can't cause clipping. Releasing the slider re-plays the preview (while the metronome is running the change is just audible live). It never affects click timing.
Settings > Advanced > Click Level sliders (Accent / Beat / Subdivision, -18 to +6 dB) balance the roles of the sample Click Sounds by ear; they apply live and to the picker's preview, and do not affect the synth sounds.

## Drum Grooves
Chosen with the Groove button in Drums mode (order as listed; `DRUM_GROOVES` in `src/audio/drumGrooves.ts`). All use the same synthesized drum sounds (kick, snare, hi-hat, ride cymbal). Each groove sets its own Count/Subdivision/Swing internally; one measure repeats.

#### Pop/Rock
Count 4, Subdivision 2, Swing off.
HiHat = every subdivision (2 per beat)
Snare = counts 2 and 4 (backbeat)
Kick = counts 1 and 3

#### Blues/Triplets (key `slowBlues`; the docs used to call it Slow Blues)
Same as Pop/Rock except Subdivision 3 (the hi-hat plays triplets).

#### Shuffle
Same as Pop/Rock but Swing on, so the hi-hat plays long-short (2:1).

#### Jazz Swing
Count 4, Subdivision 2, Swing on.
Ride = the "spang-spang-a-lang" pattern: 1, 2&, 3, 4&
Snare = counts 2 and 4, at 75% of the Pop/Rock snare
Kick = count 1 only, at 60%

#### March
Count 2, Subdivision 2, Swing off.
HiHat = every subdivision
Snare = the "and" of each beat
Kick = every beat

#### Waltz
Count 3, Subdivision off, Swing off.
HiHat = every count
Snare = counts 2 and 3
Kick = every count

## Sheets
Settings and the BPM Keypad are bottom sheets (`Sheet.tsx`): they slide up from the bottom and can be swiped down, or closed by tapping the dimmed area above them. In phone landscape they're a side panel over the dial column; on the desktop card they open inside the card (see Layout above).
While a sheet is open, the whole main screen -- including the BPM number, -/+ and Start/Stop row -- stays in place and visible, dimmed behind the sheet's backdrop; a tap there hits the backdrop (closing the sheet), never the control under it. Start/Stop stays reachable with Space on a keyboard. (Originally the plan was for Start/Stop and the BPM number to move up above an open sheet; a floating BPM/Play bar did that until 2026-09-15. Until 2026-09-24 the BPM row was still hidden while a sheet was open, which left an empty strip above short Settings pages like Button Layout.)

## Animation Area
Two animations for beta: Pendulum and Karaoke. Swipe left/right (or A / the arrows / H-L) to switch, or pick one in the Animation Row or Settings > Animation. (Page dots, removed 2026-09-27 as confusing next to the Beat Counter's dots, came back briefly 2026-09-29 as an Animation Switcher option, gone again with the quick controls.)

**Animation Row** (2026-09-29, from the two-rows wireframe; `AnimControlsRow.tsx`): three select-list buttons directly above Click/Count/Sub, on the same 3-column grid and with the same button look, so the columns line up: **Animation** (Pendulum / Karaoke), **Flash** (a lightning bolt + Off / Top / Box / Fill) and **Beat Counter** ("#s" + On / Off). A 1px divider in the page's soft ink (the header line's look) separates it from the row below. The row and its lists run in the animation area's Color (`data-anim-hue`; the generated palette scopes `--accent-muted` for it), the divider in the page's. The lists open downward for a thumb; in phone landscape a list that doesn't fit below (Flash's four rows) opens above like the pattern row's (`InlinePicker`'s `openDown`). On Karaoke, which shows the whole bar itself, the Beat Counter button is dimmed and a tap explains why in a toast; the saved setting is kept for Pendulum. The row and Settings > Animation change the same settings. It replaced the day's earlier quick controls: 32px circles in the animation area's corner (Beat Counter, Flash) and an Animation Switcher (chevron / page dots / none, Settings > Advanced > Animations; a saved value is ignored). **Settings > Advanced > Animations > Animation Row** (a look test for the phone, to remove once settled; `animRowLook.ts`): Button Height (32-44, default 40), Button Side Padding (6-12, default 10; less shows more of "Pendulum" before the ellipsis), Row Divider on/off, Divider Spacing (4-16, default 8, above and below the line). With the header off and keyboard hints showing, the Keyboard Shortcuts "?" is a 32px circle in the animation area's top-left corner, and the Beat Counter strip keeps 48px sides for it (otherwise 12px).
- The `V` / `F` keys' toasts show centered in the animation area's top third; other shortcut toasts stay above Click/Drums.

**No box** (settled 2026-09-28, from the no-box wireframe): the animation draws straight on the page's background, with no border, tint or shadow. (Until then an Animation Box switch offered a bordered, tinted panel with its own look settings -- Frame Border, Light Mode Background, corner radius and an inner shadow.) The shapes' faces (the Karaoke boxes, the Pendulum case) keep a light tint of the animation Color: 18% in Light, 15% in Dark.

**Beat Counter** (Settings > Animation, default on, or keyboard `V`; `BeatCounter.tsx`): a strip across the top of the animation area, over every animation -- each beat's number followed by a dot per subdivision click ("1 • • • 2 • • •"). Everything starts dark (and stays dark while stopped); each click lights as it sounds and stays lit to the end of the bar, and the downbeat drops back to just "1" lit. (A Start All Lit option -- all lit, darkening as the bar played -- was tried and removed 2026-09-27.) The click that just sounded is briefly a little bigger. Evenly spaced even with Swing (it's a counter, not a timeline). Count Off: one beat's worth, with a larger dot in place of the number, relit every beat. With Count and Sub both off it's hidden (it would be a single dot), and the animation takes the room. The animation below re-fits to the space that's left.

**Flash Downbeat** (Settings > Animation, default Off; `useDownbeatFlash.ts`): a brief flash on each beat 1 (never with Count Off), fading in ~150ms (less at fast tempos). Styles on trial (in this order, after Off: Top, Box, Fill -- named Header Line, Border and Background until 2026-09-29, shortened to fit the Animation Row's button; the stored keys `line`/`border`/`background` are unchanged), to pick one on a device and then make it a plain on/off: Box (a ring of the glow color inside the animation area's edge), Fill (a wash of the glow color over the animation area) and Top (added 2026-09-29: a 12px bar of the glow color flashes just below the line under the header, over the animation area's top edge -- Box's look at twice its thickness; with the header off it hangs from the animation area's top edge). Invert, Glow Ring, Inner Glow and Drawing were tried and removed 2026-09-29; a saved one loads as Off. All three flash the same color, from the animation area's Color (the Header Line's bar carries its `data-anim-hue`); **Flash in Count 1 Color** (on trial, default off) switches it from the lit-beat glow (`--anim-on`) to the Beat Counter's "1" (`--anim-count-downbeat`). `F` / `Shift+F` cycles the styles, Off included.

Animation 1: Pendulum (2026-09-26, replaced the VU-meter needle). An abstract mechanical metronome, loosely a Wittner Taktell super-mini: a rounded case with a crossbar 70% of the way down. The arm pivots on the crossbar; upright it pokes a little above the case top (for readability), and at the ends of a wide swing it passes beyond the case sides like a real one. Its short lower part ends in a counterweight inside the case that clears the walls at any swing. A round bob slides along the arm to show the tempo, like a real metronome's weight: 40 BPM at the top of the arm, 240 just above the pivot, with the MM values evenly spaced (in-between BPMs sit proportionally), gliding to a new tempo over 0.25s. It only displays the BPM; it isn't a control. Click sound syncs to the far left and right of the swing. Settings > Advanced > Animations > Swing Width sets the swing, 10-60 degrees (default 45). Rests on the left on first load. Count and Sub aren't drawn by the Pendulum itself; the Beat Counter shows them.

(Box-Dots, one box per beat with subdivision dots inside, was removed 2026-09-26: the Beat Counter covers what it showed. It's in git history before that date.)

The Spinner (a half-circle turning half a turn per beat, 2026-09-27) was removed 2026-09-28 after device testing, Karaoke taking its place; a saved Spinner or Shapes choice loads as Karaoke. Its code and settings are in git history (`SpinnerAnimation.tsx`, `spinnerLook.ts`).

Animation 2: Karaoke (2026-09-28 from wireframes; `KaraokeAnimation.tsx`). Counting syllables: a rounded box for the beat, then "&" (Sub 2), "le li" (Sub 3) or "e & ah" (Sub 4). A karaoke ball bounces onto each item exactly as its click sounds, landing on the box's flat top for the beat. Its path is split at the subdivision's fractions of the beat and driven by `BeatProgress`, and each hop is a parabola that is higher for a longer hop in time. The box holds the count number (Count 2+; on 1 the digit and the box's border are in the downbeat ink) or a heart (Count off). On each beat click the box squashes under the landing ball -- up to 14% flatter, standing on its bottom edge -- and springs back with a quick damped wobble, within 60% of the beat; the ball rides its top as it takes off. (Soft Pulse and Lub-Dub pumps were tried and removed the same day.) With Swing (Sub 2/4) the short syllable of each long-short pair is italic, in parentheses: `1 (&)`, `1 (e) & (ah)`. On Stop the ball hops home to the first box.

The whole bar shows: every box numbered, each followed by its syllables, in rows centered left to right. The syllables are evenly spaced (Swing too) by the widest one the Sub has plus **Item Gap** (Settings > Advanced > Animations > Karaoke, 0-40, default 12: the space between neighbouring items' edges, box to syllable and between beats too), so "le li" packs tighter than "(e) & (ah)" -- until 2026-09-28 every item was a box-width step apart whatever the Sub. A beat's box and syllables never split across rows, and the number of rows is whichever makes the bar biggest in the frame, with the beats spread evenly (4 beats go 2 + 2, never 3 + 1). Only the first row has room above it for the ball; on lower rows its hop can pass over the row above. With Count off it's a single beat: the heart box and its syllables. With a Count the Beat Counter hides (same information). Everything after the ball in the bar is dimmed, lighting as it lands; with Sub off the ball bounces box to box. (It began as a Show All Counts option beside a one-beat-per-line layout -- the box's number changing each beat -- which was removed the same day, along with its Swing Spacing option (Even / By Timing) and the Ball with Sub Off and Light Syllables switches, now always on.)

**Wrap-Around Distance** decides each hop that goes left (to the next row, or back to the start of the bar): if the ball would move left by more than this many px it wraps round instead -- it carries on right, off the frame's edge, and comes in from the left edge onto its target (a second ball, one view-width back, slides in as the first slides out); shorter ones just hop back. 0 = always wrap, the maximum = never. Default 160px. (It replaced a Hop Back / Wrap Around picker; a Scrolling Line option before that, the line sliding left under the ball, was too hard to follow while playing.) With Count and Sub both off the hop is zero distance, so the ball bounces in place on the box.

The Karaoke settings (Settings > Advanced > Animations, `karaokeLook`) are Item Gap and Wrap-Around Distance.

## Play Button 
A flat circle in the pale accent fill with a crisp ring (3px, with a 3px page-colored gap, in the strong accent shade), so it's obviously the primary button; pressing it sinks it 2px and squishes it 2%. Settled on-device 2026-09-28 (the Strong Fill, Ring, Ring Thickness/Gap and Press Squish test settings are gone); Settings > Advanced > Start/Stop & -/+ Buttons still has Button Size and Drop Below Row.

**-/+ look test** (2026-09-29, same Settings page, `stepperLook.ts`): **Plain -/+ (no pill)** (default off) replaces the pill with bare, bolder - and + in the BPM number's color and a thin accent divider between them, with **-/+ Size** (18-44px, default 30) and **-/+ Line Thickness** (2-7px as drawn, default 4). Plain's touch areas fill the BPM row's full height (taller than the number) and reach down to 2px short of the dial ring's top (following Space Above Dial and Drop Below Row), so a slightly low tap on -/+ can't become the first tap of a dial double-tap, which would jump the BPM.
Uses standard Play Triangle and Stop Square icon, not text labels.
Stopping Metronome resets Count and Subvidision (if they are 2+) or Drum Groove, depending on Sound Mode.

## BPM Dial
This is a focal point of the app. UI element was inspired by physical and virtual thermostat dials.
It is not a complete circle. There is a gap at the bottom. 
BPM range is 40 (left side) up to 240. Tick marks are MM values. 
Tapping anywhere along the outter dial will set the App BPM to the nearest MM value.
User can drag the Thumb along the Dial to any BPM value.
The current BPM value is displayed in large type in BPM Info row 
Tap the BPM number to open Keypad to enter BPM by typing the full number.

## BPM Keypad Sheet
See `docs/wireframe - bpm keypad sheet.png`
Numeric BPM entry keypad as a bottom sheet. Match behavior especially for pointer-event details — they are there to fix real bugs.

**Real-device history (2026-09-21), for whoever touches this next:** two native-keyboard redesigns
of this feature were tried and reverted before settling back on the custom grid below -- (1) a real
`<input>` inline in the main screen's own layout in place of the Click/Count/Sub row, felt visually
jarring; (2) the same input in a top-pinned modal (the since-removed AppNamesModal.tsx's recipe), which fixed the
visual issue but not the ergonomics one: a numeric-only native keyboard has no built-in commit key,
so wherever the Set/Done button ended up it was a reach away from the keyboard, unlike this grid's
own checkmark key, which sits right where the thumb already is. Both attempts kept
`evaluateKeypadCommit` (`keypadLogic.ts`) unchanged throughout -- it only ever cared about the final
digit string, never how it was typed, so it needs no further change if this is ever revisited.

**Layout (2026-09-22 pass):** the sheet uses the shared sheet header (`src/sheet/SheetHeader.tsx`, same bar as Settings): **X** top-left = cancel, title "Set BPM", **✓** top-right = commit. Below it: the entry display (large, in the BPM font), a hint row ("Now N" = the current BPM, since the sheet covers the main number; the range on the right), then the key grid. Display, hint row and grid share one narrow centered column (`--keypad-width`, 264px to start) so a thumb from either hand reaches every key one-handed. On open, the sheet adds a bottom spacer (if needed) so its entry display lands on the same row as the main screen's BPM number (the button that opened it) -- a balance between reach and keeping the finger near the 1-2-3 row. Aligning the 1-2-3 row itself with the number was tried first (2026-09-22) and put the sheet too high. On a 390x844 or 375x667 phone the natural sheet height already lands there (spacer 0); taller phones get a spacer. The spacer is clamped to the sheet's max-height (90vh for this sheet; Settings keeps 72vh). Header buttons are 40px circles with a 52px touch area.

**Empty digit slots** are drawn as a thin 2px line in a fixed-width cell (as wide as the BPM font's widest digit). Chosen on-device 2026-09-22 from a temporary test setting that also offered a dot, a box per digit, and the original underscores (which felt heavy).

BPM Entry Text Box shows 3 empty slots (thin lines) to indicate it's empty and ready for input. Each typed digit fills a slot from right to left in the display (like a physical calculator).

**Key grid**
Order from top to bottom row: `1 2 3 / 4 5 6 / 7 8 9 / Clear 0 ⌫`. ⌫ deletes the last typed digit (bottom-right, as on the iOS number pad); Clear empties the entry (bottom-left, as on a calculator). Commit is only the header's ✓ -- an earlier version (657ee2f) also had a ✓ key bottom-right in the grid; removed 2026-09-22 to test the standard layout on-device.

**Live validation** (`keypadStatus` in `keypadLogic.ts`): while typing, the entry is empty, *partial* (can still reach 40-240 by typing more, e.g. `2`), *valid*, or *invalid* (no continuation can, e.g. `25`, `300`). A single digit is never flagged invalid, even `3` -- a warning after one digit forced the user to do the math; two digits are easy to reason about. The ✓ is muted until the entry is valid, then filled with the accent. Invalid dims the digits and the range hint reads "Out of range · 40–240". Pressing ✓ on a partial/invalid entry keeps the sheet open, keeps the digits, and shakes the display (no toast).

Pressing Check/Enter with empty BPM Text Box is the same as canceling/closing the Keypad sheet.

**Hardware keyboard** while open: digits, Backspace, Delete (clear), Enter (commit), Escape (cancel). On the main screen, typing a digit opens the keypad with that digit already entered (and `B` opens it empty) -- see Keyboard Shortcuts below.

**Digit keys, Clear and ⌫ fire on `pointerdown` with `e.preventDefault()`.** Immediate response, and preventDefault stops synthetic mouse events / focus / scroll from following.

**The check (commit) key is different: it fires on `pointerup`, and its `pointerdown` handler only calls `e.preventDefault()`.**
Rationale: committing closes the sheet. If commit fired on pointerdown, the sheet would unmount under the still-down finger and the subsequent up/click would "punch through" to whatever control is now under that point (the transport buttons). Commit on pointerup + preventDefault on pointerdown means the sheet closes only after the finger lifts, and no phantom press reaches the layer below. Do not "simplify" this to onClick.

**Digit entry — rolling 3-digit buffer:**
At 3 digits a new digit shifts the oldest out (typing `1 2 0 5` leaves `205`). No leading-zero special-casing (`089` is 89).

**Check/Enter button (`commit`):**
- Empty buffer → treat as cancel: close the sheet, clear digits.
- `parseInt(digits, 10)` in `[40, 240]` → accept.
- Otherwise → **do not close**; shake the display and leave the digits so the user can correct them.

Always open with an empty buffer — never prefill the current BPM ("Now N" shows it for reference). The one exception is opening it by typing a digit on a hardware keyboard: that digit is the user's own first keystroke, so it's already in.

Cancelling BPM Keypad (X, backdrop, swipe down, Escape) never changes App BPM.

## Acceptance checks
- Typing `1 2 0` then ✓ sets BPM to 120; sheet closes on finger lift, and no control beneath the check key activates.
- Typing `3` shows no warning; typing `3 5` shows the invalid state; ✓ keeps the sheet open, shakes the display, digits preserved.
- The blanks and digits don't shift sideways while typing (fixed-width cells).
- Typing four digits leaves the last three; ⌫ removes the last one.
- Reopening the sheet always shows 3 empty slots and the current BPM as "Now N".
- Rapid ✓ / reopen cycles produce no BPM drift.


## Tap Tempo
Tapping happens on the dial's center Tap button, on the main screen; there is no sheet or Undo -- the app has one live BPM. Logic in `src/bpm/tapTempo.ts` (`TapSession`, pure) and `src/bpm/useTapSession.ts` (timeout, UI state, owned by MainScreen). Aimed at finding the rough tempo of a steady recording (a pop song, usually around 120), so it's deliberately simple:

- **Algorithm** (Settings > Advanced > Tap Tempo, both kept for beta testers to compare; default Average). Both work on gap *lengths* (ms), not per-gap BPMs, so a late tap followed by an early one cancels out, where averaging BPMs reads high (99.7 and 150 BPM around a true 120 gave 123). Tap times are the events' own sub-millisecond timestamps (`e.timeStamp`, pointer or key), kept as floats throughout; only the BPM that's set is rounded (and clamped to 40-240).
  - **Average:** 60000 / the average of the last *N* gaps (Average Of, 1-8, default 4), fewer while the session has fewer.
  - **EMA:** 60000 / an exponential moving average of every gap in the session, seeded with the first (EMA Alpha, 0.05-0.9, default 0.20: the weight of each new gap).
  - No outlier handling either way: aimed at the rough tempo of a steady recording, where a stray tap only nudges the estimate.
- **Minimum Taps** (2-8, default 4 = 3 gaps): nothing changes the app's BPM until this many taps; from then on every tap sets it, and the ring flashes once on the first. Stopping before this changes nothing.
- Taps faster than 240 BPM (a double bounce) are dropped as mistaps.
- **Ending:** no tap for Timeout ms (1000-2000, default 1600 -- just longer than a 40 BPM gap of 1500ms; at or below 1500, tempos under 60000 / ms BPM can't be tapped and the Settings hint says which), or any press outside the Tap button (Start/Stop, -/+, the BPM number, the dial, Settings...) -- a capture `pointerdown` listener ends the session before that control acts. A session that set the BPM keeps it, so "tap, then Start" starts at the tapped tempo. A running metronome keeps playing and follows the tapped BPM.
- **UI:** during a session the button grows to Active Tap Size (72-160px, default 120) -- a bigger target, and the sign a session is on -- and shrinks back when it ends. A toast above it counts down ("3 more to set BPM", "2 more...", "1 more..."), then says "Taps now updating BPM" and the button's border turns Strong; the toast goes when the session ends. Each tap flashes the button.
- Each tap plays the high 3000Hz "ping" (separate from every Click Sound, not affected by the Filter), on pointerdown, with a click-tied resume() for iOS. Keyboard: `T` taps (it used to be Space, which is now Play/Stop); any other shortcut ends the session.
- Every tap logs a `[tap]` line to Info Logs (event, taps to go, the gap's BPM, the average's and the EMA's unrounded BPMs -- both, whichever is chosen -- and the BPM) for tuning the settings on a device.
- History: on 2026-09-24 a beat-based timeout and a live Avg/EMA readout under the BPM number were tried and removed. Before that, a session ran in phases (anchor on K agreeing intervals, refine with an EMA, recover missed/extra taps, re-anchor on agreeing outliers) with progress dots on the Tap button, which fingers covered. Replaced by the plain average to see whether it's good enough for the main use case; `git log -- src/bpm/tapTempo.ts` has the old version.

## Keyboard Shortcuts
For a desktop browser or a tablet with a keyboard: Gmail-style single keys (Space or P = Play/Stop, T = Tap, J/K, -/= or the up/down arrows = BPM -1/+1 (with Shift = skip MM marks), digits open the BPM Keypad with that digit typed, C/S/D/G = pattern, W = Click Sound (with a toast above the Click button), [ ] = volume, A/Shift+A, the left/right arrows or H/L = animation, Z = Theme (Light/Dark/System, with a toast), R = check for an update, or Reload when the new-version banner is showing, `?` = the shortcut list, `,` = Settings, Esc = close the shortcut list or end a tap session). Inside Settings the arrows (or vim's h/j/k/l) move between rows (and through the Color swatches), right/Enter opens a row, left/Esc goes back a page, Esc on the top page closes. Settings > Keyboard Shortcuts turns them off (default on; the Keypad's and Settings' own keys keep working) and has Show Hints (default on: a "? Shortcuts" chip at the top right of the main screen and key names in hover tooltips, shown only where a mouse/trackpad or a real keypress has been seen) and a "View Shortcuts" row. Full keymap, scoping rules and rationale: `docs/keyboard-shortcuts-spec.md`; the registry is `src/keyboard/shortcuts.ts`.

## Footer Row
The volume button (a speaker, switching to a filled muted icon at 0) under Click and the Settings gear under Sub. The speaker opens a vertical volume slider above it, which stays open until a tap lands anywhere else (that tap still does what it landed on) or Esc. The slider moves in steps of Volume Step (Settings > Advanced > Audio, 1-25%, default 2%; each arrow key moves one step). (On an iPhone the label used to keep showing the last value, e.g. 6%, after a drag reached 0% until the finger lifted: WebKit skipped drawing that change. The pop-up now nudges a repaint one frame after each change -- FooterRow.tsx.) **Double-tap the speaker button, or the slider, to mute**; double-tapping again while muted goes back to the volume it had before the mute (a double-tap on the speaker also leaves the pop-up as it was before the first tap -- from closed it flashes open for a moment, so a single tap never has to wait) (remembered while the app stays open; with nothing remembered, 50%). The first tap of a double-tap still moves the volume for a moment, since a tap sets it right away. (Until 2026-09-28 Settings > Advanced > Audio could switch to the original always-visible horizontal slider instead.)

## Themes
Two independent settings: **Theme** (Light, Dark or System -- System follows the OS; keyboard `Z` cycles them) and **Color** (which palette is active). Every Color defines its own Light and Dark pair, so any Theme/Color combination works.

**Settings > Color** lists 30 Colors as swatches in three groups, each sorted round the color wheel:
- **Classic** -- the 6 hand-tuned originals: Apricot (the default), Forest Green, Deep Indigo, Antique Brass, Burgundy, Teal (`src/settings/palettes.ts`).
- **Soft** and **Rich** -- 12 generated hues each (Rose, Vermilion, Amber, Yellow, Lime, Emerald, Aqua, Sky, Blue, Violet, Purple, Magenta), Rich being more saturated (`src/settings/explorerPalettes.ts`; background in `docs/color-candidates.md`).

**Separate Animation Area Color** (a switch at the top of the Color page, off by default): off, one Color colors the whole screen; on, the Animation Area runs its own Color. A Main area / Animation area pair of tabs then picks which area the swatches set. The animation's pick is remembered while the switch is off. It works through a `data-anim-hue` attribute on the animation frame that re-declares only the colors the animations use.

People pick from this fixed set; there are no free-form colors. That's what lets every Color x Theme x animation-Color combination be checked for readability ahead of time (`npm run audit:palette -- --strict`, 1800 combinations) instead of at runtime.

How it's built: every Color is defined once in code (`palettes.ts`, `explorerPalettes.ts`); `npm run palette` turns them into `src/palette.generated.css` (plain custom properties, no `light-dark()`), and components only read semantic CSS custom properties from it -- adding a Color means adding one entry to `palettes.ts`, not touching component code. The authored tokens are `--bg`, `--surface`, `--text-primary`, `--text-secondary`, `--accent` (fills/strokes), `--accent-muted`, `--border`, plus the Light/Dark-independent glow `--highlight`/`--highlight-soft` (Box-Dots/Orbit "active" glow, also the Settings swatch). The tokens that must meet a contrast bar are *derived* by the generator: `--accent-text` (the accent as text/icon ink), `--on-accent`/`--on-highlight` (labels on filled controls), `--inverse-accent`. Small aliases in `index.css` name roles: `--inverse-bg`/`--inverse-fg`, `--track`, `--tick-major`/`--tick-minor`, and the `--anim-*` set the three animations read. See `docs/color-audit.md` for the full token/usage/contrast audit.

Theme and Color are main settings: Advanced > Restore Defaults doesn't change them. (History: until 2026-09-23 the animation's Color was Settings > Advanced > Animations > Animation Color -- Match, Partner or any Color -- and the generated palettes were only in a "Color Explorer" beta with voting; a saved "Partner" choice carries over as the partner Color with the switch on.)

## App Settings
A bottom sheet opened by the gear button (or `,`). Every change applies and saves immediately; the header's ✓ just closes it. Top-level rows:
- **Click Sound** -- see Click Sound above (includes the Filter slider).
- **Animation** -- which animation shows (Pendulum / Karaoke), Beat Counter, Flash Downbeat; see Animation Area. (The animation area's ⋯ button that opened this page was replaced 2026-09-29 by quick controls, then by the Animation Row.)
- **Button Layout** -- Start/Stop on the right (default) or left of the BPM row, for left-handed one-handed use.
- **Theme** -- Light, Dark or System.
- **Color** -- see Themes.
- **Keyboard Shortcuts** -- On/Off (default on), Show Hints (default on) and View Shortcuts; see Keyboard Shortcuts above.
- **Advanced > Animations** has the Karaoke Wrap-Around Distance and the Pendulum's settings (see Animation Area).
- **Advanced** -- tuning and test pages (their sheet headers are an accent-colored band with a small "ADVANCED" label over the title, so they're easy to tell from the regular pages): BPM Dial, Tap Tempo (Algorithm: Average with Average Of, or EMA with EMA Alpha; Minimum Taps, Timeout, Active Tap Size -- see Tap Tempo above), Start/Stop & -/+ Buttons (Button Size, Drop Below Row; the -/+ look test below), Animations (incl. the Animation Row look test), Audio (Click Level), Fonts & Header (BPM Number Weight and Size, BPM Dial Font Size; the font itself is Open Sans, bundled with the app so it works offline -- the BPM Font picker was removed 2026-09-28), Debug (overlays, Console Debug Logging, Info Logs, Restore Defaults). Restore Defaults resets only these Advanced settings.
- **Check for Updates** button and the build ID at the bottom.

Volume isn't in Settings -- it's the footer's volume button. There is no Tap Click on/off toggle: Tap Tempo's ping always plays.

## Saved State
App should store/remember these parameters between using the app:
- Selected BPM
- Selected Animation
- App Volume
- Click or Drums settings
  - Click: Count, Subdivision, Swing, Click Sound
  - Filter (darken)
  - Drums: Grove name
- App Settings values

## Non-Features
These are things intentionally not included in this app (I tried some in prototyping phase):
- BPM/Click/Drums history or Undo
- Favorite/Saved BPM/Click/Drums or Song Set Lists
- BPM Ruler/Slider with zoom. Instead the main UI is now a Dial.
