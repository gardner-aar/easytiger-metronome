# Features (EasyTiger Metronome)

## BPM and MM Values
BPM range of this app is 40-240 inclusive, just integers.
Some of these are special MM (Maelzel's Metronome) values from old mechnical metronomes. 
I've extended these from 208-240 going by 8s. Here is the full set of MM values for this app:
40	42	44	46	48	50	52	54	56	58	60
63	66	69	72	76	80	84	88	92	96	100
104	108	112	116	120	126	132	138	144	152	160	
168	176	184	192	200	208	216	224	232	240

## Main Screen
The "big buttons" layout (2026-09-30, from the "2-big-buttons v1" wireframe; it replaced the app name header, the Animation Row, the Click/Count/Sub row and the footer row). Areas from top to bottom:
- **Top row** (`TopBar.tsx`) -- the **Visual pill** in the middle, in the animation area's Color, summing up the Visual sheet's settings ("Pendulum · #Dots · Flash", leaving out what's off; the Beat Counter's part says what it shows -- "#" for the Count's numbers, "Dots" for the Sub's dots, so "#Dots", "#" or "Dots", 2026-10-13); tap it for the Visual sheet. The Settings **gear** centered in the space to its right. The space to its left holds the EasyTiger logo (`TigerLogo.tsx`, 2026-10-11), with a round **?** (the shortcut list) where a keyboard is likely. (A "Visual" caption sat above the pill until 2026-10-01.)
- **Animation Area** -- most of the top half; swipe (or A / the left-right arrows / H-L on a keyboard) to change animation, and tap its middle to start or stop (see Animation Area).
- **BPM / Sound row** (`BpmSoundRow.tsx`) -- three equal columns: the BPM number in the first (tap for the BPM Keypad), the **Sound pill** across the other two. Only the number has a small caption ("BPM"; the pill's "Sound" caption went 2026-10-01). The number's box is trimmed to its digits (the font's line box added ~14px of empty space above them), so the caption gap is the gap as seen. The pill ("Count 4 | Sub 2", or in Drums mode just the groove, "Pop/Rock" -- "Drums · Pop/Rock" until 2026-10-11, and the groove's own Count | Sub, "Pop/Rock · 4 | 2", was tried 2026-10-12 and dropped as more confusing than helpful; since 2026-10-11 Count and Sub are always shown, "Count off | Sub off" when off ("–" was tried briefly) and swing "Sub 2S" ("2s" until 2026-10-12), as on the sheet's chips, and the Click Sound is left out -- it only fit as "Wo..." beside them; before that "Click 4@2 · Wood", and "Count 4 · Sub 2 · Wood" was tried briefly on 2026-10-06) is a little taller than the digits (8px) and in the main area's Color; both pills start with an icon (a waveform on Sound, stacked animation frames on Visual -- an eye, a popcorn bucket and a video camera were tried first) and end in a chevron at the right end, with the text centered between them (2026-10-11); tap it for the Sound sheet. A change queued for the beat sweeps a fill across it. In phone landscape the pill is narrower, so Click mode's label goes on two lines, Count over Sub, at 14px (2026-10-14); a groove's name stays one line.
- **Dial** -- Start/Stop in the center; **-** and **+** at the top corners, in outlined circles the size of Tap's; **Tap** at the bottom-left and the **volume** button at the bottom-right, level with the ring's open ends (the two swapped sides 2026-10-01 and back 2026-10-06; Tap grows up and to the right). The whole cluster (the BPM/Sound row included) is the dial's drag surface, but a touch on any button belongs to that button.

Sizes and spacing were live-tunable in Settings > Advanced > Main Layout and Spacing until 2026-10-06, for settling the look on a phone; the final values are locked as custom properties at the top of `MainScreen.css` (docs/config-cleanup-oct5.md): the Visual pill 34px tall, 56% of the row, 12px text; the pills' arrows 120% of the text, 3.25 thick; the Sound pill 8px taller than the BPM digits, 16px text; the BPM caption 13px, 4px above the digits; Play 80px; the four corner buttons 48px, with an 18px -/+ glyph drawn 2px thick; Tap's session rectangle 200 x 100 with 16px corners; the top row 4px above and below (20px above in phone landscape, to line up with the dial side); 20px between the BPM/Sound row and the ring and -8px below the dial; the landscape column divider stopping 36px short of the top and bottom; and the Visual/Sound sheets' backdrop at 40%. The corner buttons form two columns, 141.8 units (the dial is 320 across, so they scale with it) either side of the dial's center, with - and + 110.8 above it and volume and Tap 122.8 below -- far enough that a slightly-missed tap stays off the ring, near enough that - and volume stay inside the landscape divider. (Volume and Tap sat ~10 units further in until 2026-10-06.)

### Visual and Sound sheets
Bottom sheets (`VisualSheet.tsx`, `SoundSheet.tsx`); ✓, a tap outside or a swipe down closes them. Their backdrop dims 40% (`--ml-picker-backdrop`; a Main Layout setting until 2026-10-06), lighter than Settings' at first and the same since 2026-10-01.
- **Visual:** in the animation area's Color (`data-anim-hue` on the panel, 2026-10-09), matching the Visual pill; chip rows only, kept compact (no help text but the swipe tip): Animation (Pendulum / Bounce), Show Count # and Subdivision Dots (Off / On -- the Beat Counter; "Show Count & Subdiv" until 2026-10-13, "Beat Count" until 2026-10-09; greyed on Bounce, which shows the count itself, with "N/A because Bounce shows count & subdiv already", or with Count and Sub both off, "N/A because Count and Subdivision are off"; still changeable), Flash Downbeat (Off / Top / Box / Fill). (Settings > Animation was removed; Flash in Count 1 Color was removed 2026-10-01 -- the flash is always the lit-beat glow.)
- **Sound:** Click | Drums; in Click mode Count (Off 2 3 4), Subdivision (Off 2 2S 3 4 4S -- "–" until 2026-10-12; "S = Swing rhythm (long-short long-short ...)") and a Click Sound row that drills into the list of sounds; in Drums mode the Groove list. While stopped, tapping a sound or a groove also previews it (2026-10-12, `useSoundPreview.ts`): a loop at a fixed 88 BPM (120 for Jazz Swing and Waltz; sounds in the 3-count, 2-sub preview pattern, grooves in their own pattern), never the app's BPM, with animated "now playing" bars beside its name. It keeps going until the same row is tapped again (stop) or another is picked (switch), and stops on leaving that list (back, Click/Drums), closing the sheet, the metronome starting, or the app going to the background. Changes made while playing land on the beat, and the waiting choice pulses. (Settings > Click Sound was removed. The Filter was here from 2026-09-30 to 2026-10-01; it's now Settings > Advanced > Audio > Darken.)
- Space still plays/stops while either is open.

### Layout: phone landscape and desktop (2026-09-24)
- **Phone landscape** (landscape and at most 500px tall, so iPads keep the portrait layout): two columns. The dial cluster (BPM/Sound row and the dial with its buttons) gets its own column on the right; the top row and the Animation Area stack on the left. (Until 2026-09-30 the dial column followed Settings > Button Layout's handedness, since removed.) It's CSS grid areas only (`MainScreen.css`); the DOM and Tab order are the same as portrait. The dial is sized by the screen's height (`--dial-width`, `index.css`), which still comes out at the full 320px on current phones. Left/right safe areas are padded, since the notch can be on either side. Sheets become a near-full-height panel. Settings is centered (it isn't used mid-performance, so both hands are fine, and a panel off to one side felt odd). The BPM Keypad, a real-time control, sits over the dial column on the right, puts its display and hint beside the key grid (48px keys), and skips its line-up-with-the-BPM-number spacer. (The inline Click/Count/Sub/Groove lists and their landscape placement went with the pattern row, 2026-09-30.)
- **Desktop browser** (mouse/trackpad, window at least 600x600): the app is a phone-sized card (480px wide, up to 900px tall, rounded, shadow and hairline) centered on a surround that's darker than the app in both themes (`--surround`, derived from each Color: a muted darker tint in Light, near-black in Dark). An inverted (light) surround in Dark mode was considered and rejected: on a laptop it's most of the screen, a big bright field in a dim room. The card clips and contains fixed-position children, so sheets and their backdrop open inside it; the update banner and toast line up with its top and width (was BUG-004). A Portrait/Landscape choice for the desktop card is a possible later step.
- Both confirmed on real devices 2026-09-24 (desktop browser; iPhone: rotation while playing, the notch side, the Keypad and pattern lists in landscape). Not yet checked: iOS 16.x, Android.

## Sound mode, Count and Sub
Set in the Sound sheet (see Main Screen): **Click / Drums** is the sound mode; in Click mode **Count** (Off, 2, 3, 4; Off: no accent, every beat alike) and **Sub** (Off, 2, 2S, 3, 4, 4S -- the `S` options are swing, which only applies to 2 and 4, so swing is part of this list rather than a separate toggle); in Drums mode the **Groove** (Drum Grooves below). Changes made while playing are queued to land on the beat (docs/spec-transitions.md): the Sound pill shows a fill sweeping across it for as long as the wait takes, and in the open sheet the pending choice pulses. Keyboard: D, C, S, G (Shift reverses) -- see Keyboard Shortcuts. (From 2026-09-13 to 2026-09-30 these were three buttons under the Animation Area, each opening a list.)

## Click Sound
Chosen in the Sound sheet's Click Sound list (Settings > Click Sound until 2026-09-30), from a list of pre-defined Click-Kits (a Click-Kit is the set of three sounds -- accent, beat, subdivision -- behind one choice; the UI calls it a "Click Sound"). Tapping a row previews it -- a loop until tapped again (see Main Screen's Sound sheet), always the same fixed pattern (Count 3, Subdivision 2, 88 BPM) regardless of the current Count/Subdivision/BPM, so the accent, beat and subdivision sounds are always heard and sounds can be compared like for like (previews only play while the metronome is stopped). Currently (labels shortened 2026-10-06 to fit the Sound pill, which no longer shows the sound; full names again 2026-10-12): Synth 1 (clean sine, the original click), Synth 2 (a more cutting synth for loud rooms: two inharmonic square waves through a band-pass plus a brief, low noise burst), Woodblock and Cowbell (WAV samples, three per kit; labelled Wood and Metal until 2026-10-12). Sample kits load once at startup and fall back to Synth 1 if they can't. Sample tails ring out naturally and are never cut short (including on Stop). To add or re-tune a kit, export the raw WAVs into samples-src/ and run `npm run samples`; see src/audio/clickKits.ts and scripts/processSamples.ts. Keyboard: W cycles it (Click mode), with a toast.
Settings > Advanced has the **Filter**, "Treble Reduction": None / Some / More (2026-10-17; a "Darken" slider from -3 to 0 before; Settings > Sound & EQ from 2026-10-01 to 2026-10-04, the Sound sheet's before that): the click sounds are authored bright and clear, and this softens the high end of everything the metronome plays -- clicks and drum grooves, but not Tap Tempo's ping -- for a speaker, room or headphones where that is too harsh. It only cuts (a high shelf at 3 kHz: Some -8 dB, More -16 dB), so it can't cause clipping. Picking a choice re-plays the preview (while the metronome is running the change is just audible live). It never affects click timing.
Settings > Advanced > Click Level sliders (Accent / Beat / Subdivision, -18 to +6 dB) balance the roles of the sample Click Sounds by ear; they apply live and to the picker's preview, and do not affect the synth sounds.

## Silent switch, background and other apps
(2026-10-15; details in `docs/install-onboarding-plan.md` "Other issues" item 1.) On Safari 17+ the app sets the audio session to `playback` at startup, so the click plays with the iPhone on Silent. (On iOS 16 the silent switch still mutes it, which is why Settings > Install App's "No sound?" tip is there.) The click plays only while the app is on screen: switching away is a real Stop (the Play button, the Now Playing entry and the animation all show stopped when you return), because iOS slows a background page's timers too much to keep time. While playing, the Dynamic Island / Lock Screen shows "N BPM" with the tiger icon. `playback` doesn't mix with other apps: pressing Play or Tap while Spotify plays pauses it (the first press takes about a second while iOS hands the audio over), and starting Spotify stops the metronome. Tapping along to a song is deferred to a future version. Settings > Advanced > Audio Session switches between auto / ambient / playback for testing (not saved).

## Drum Grooves
Chosen with the Groove button in Drums mode (order as listed; `DRUM_GROOVES` in `src/audio/drumGrooves.ts`). All use the same synthesized drum sounds (kick, snare, hi-hat, ride cymbal). Each groove sets its own Count/Subdivision/Swing internally; one measure repeats.

#### Pop/Rock
Count 4, Subdivision 2, Swing off.
HiHat = every subdivision (2 per beat)
Snare = counts 2 and 4 (backbeat)
Kick = counts 1 and 3

#### Blues (key `slowBlues`; "Blues/Triplets" until 2026-10-12, and the docs used to call it Slow Blues)
Same as Pop/Rock except Subdivision 3 (the hi-hat plays triplets).

#### Shuffle
Same as Pop/Rock but Swing on, so the hi-hat plays long-short (2:1).

#### Jazz Swing
Count 4, Subdivision 2, Swing on.
Ride = the "spang-spang-a-lang" pattern: 1, 2, 2&, 3, 4, 4& (2 and 4, with the snare, added 2026-10-12)
Snare = counts 2 and 4, at 75% of the Pop/Rock snare
No kick (count 1 at 60% until 2026-10-12)

#### March
Count 2, Subdivision 2, Swing off.
HiHat = every subdivision
Snare = the "and" of each beat
Kick = every beat

#### Waltz
Count 3, Subdivision off, Swing off.
HiHat = every count
Snare = counts 2 and 3
Kick = count 1 only (every count until 2026-10-12)

## Sheets
Settings, the Visual and Sound sheets and the BPM Keypad are bottom sheets (`Sheet.tsx`): they slide up from the bottom and can be swiped down, or closed by tapping the dimmed area above them. In phone landscape they're a side panel over the dial column; on the desktop card they open inside the card (see Layout above).
While a sheet is open, the whole main screen -- including the BPM number, -/+ and Start/Stop row -- stays in place and visible, dimmed behind the sheet's backdrop; a tap there hits the backdrop (closing the sheet), never the control under it. Start/Stop stays reachable with Space on a keyboard. (Originally the plan was for Start/Stop and the BPM number to move up above an open sheet; a floating BPM/Play bar did that until 2026-09-15. Until 2026-09-24 the BPM row was still hidden while a sheet was open, which left an empty strip above short Settings pages like Button Layout.)

## Animation Area
**Tap to start/stop** (2026-10-04): a tap anywhere on the animation area plays or stops the metronome, like pausing a video. (Until 2026-10-06 it had an on/off in Settings > Controls and a centered zone whose width was Settings > Advanced > Animations > Tap Area Width; both were locked at on and the whole area.) A tap is a touch that moves at most 10px and lifts within 500ms; anything else is left to the swipe, so a swipe that starts in the zone still changes the animation. It acts on lift (a completed gesture, which iOS Safari's audio unlock wants) with a second, independent resume() on the same tap's click. The first 4 taps show "Started · tap again to stop" / "Stopped · tap again to start" in the area's toast (top sixth, centered); Advanced > Debug > Restore Tip Counters brings them back.

Two animations for beta: Pendulum and Bounce (called Karaoke until 2026-09-30; the stored key is still `karaoke`). Swipe left/right (or A / the arrows / H-L) to switch, or pick one in the Visual sheet. (Page dots, removed 2026-09-27 as confusing next to the Beat Counter's dots, came back briefly 2026-09-29 as an Animation Switcher option, gone again with the quick controls.)

**Animation Row** (2026-09-29 to 2026-09-30): Animation / Flash / Beat Counter pickers above Click/Count/Sub, replaced by the Visual pill and sheet; see git history (`AnimControlsRow.tsx`, `animRowLook.ts`).
- The `V` / `F` keys' toasts show centered in the animation area's top third; other shortcut toasts stay above Click/Drums.

**No box** (settled 2026-09-28, from the no-box wireframe): the animation draws straight on the page's background, with no border, tint or shadow. (Until then an Animation Box switch offered a bordered, tinted panel with its own look settings -- Frame Border, Light Mode Background, corner radius and an inner shadow.) The shapes' faces (the Karaoke boxes, the Pendulum case) keep a light tint of the animation Color: 18% in Light, 15% in Dark.

**Beat Counter** (the Visual sheet, default on, or keyboard `V`; `BeatCounter.tsx`): a strip across the top of the animation area, over every animation -- each beat's number followed by a dot per subdivision click ("1 • • • 2 • • •"). Everything starts dark (and stays dark while stopped); each click lights as it sounds and stays lit to the end of the bar, and the downbeat drops back to just "1" lit. (A Start All Lit option -- all lit, darkening as the bar played -- was tried and removed 2026-09-27.) The click that just sounded is briefly a little bigger. Evenly spaced even with Swing (it's a counter, not a timeline). With Count off it's just the Sub's dots, one per click, restarting every beat, and the Visual pill says "Dots" instead of "Count" (2026-10-09; hidden 2026-10-06 to 10-09; a larger beat dot then the rest before that). With Count and Sub both off it's hidden, the animation takes the room, and the Visual pill leaves out "Count". The animation below re-fits to the space that's left.

**Flash Downbeat** (the Visual sheet, default Off; `useDownbeatFlash.ts`): a brief flash on each beat 1 (never with Count Off), fading in ~150ms (less at fast tempos). Styles on trial (in this order, after Off: Top, Box, Fill -- named Header Line, Border and Background until 2026-09-29, shortened to fit the Animation Row's button; the stored keys `line`/`border`/`background` are unchanged), to pick one on a device and then make it a plain on/off: Box (a ring of the glow color inside the animation area's edge), Fill (a wash of the glow color over the animation area) and Top (added 2026-09-29: a 12px bar of the glow color hangs from the animation area's top edge -- Box's look at twice its thickness; it hung under the app name header's line until the header was removed 2026-09-30). Invert, Glow Ring, Inner Glow and Drawing were tried and removed 2026-09-29; a saved one loads as Off. All three flash the same color, the lit-beat glow (`--anim-on`) from the animation area's Color (the Top bar carries its `data-anim-hue`). (Flash in Count 1 Color, the Beat Counter's "1" instead, was on trial until 2026-10-01; a saved value is ignored.) (Its `F` / `Shift+F` keys were removed 2026-10-12: `V` opens the Visual sheet.)

Animation 1: Pendulum (2026-09-26, replaced the VU-meter needle). An abstract mechanical metronome, loosely a Wittner Taktell super-mini: a rounded case with a crossbar 70% of the way down. The arm pivots on the crossbar; upright it pokes a little above the case top (for readability), and at the ends of a wide swing it passes beyond the case sides like a real one. Its short lower part ends in a counterweight inside the case that clears the walls at any swing. A round bob slides along the arm to show the tempo, like a real metronome's weight: 40 BPM at the top of the arm, 240 just above the pivot, with the MM values evenly spaced (in-between BPMs sit proportionally), gliding to a new tempo over 0.25s. It only displays the BPM; it isn't a control. Click sound syncs to the far left and right of the swing. Settings > Advanced > Animations > It swings 33 degrees each way (Swing Width, a setting until 2026-10-06, locked at 46%), and a Stop in the first third of a half-swing falls back to the side it came from (Stop Fall-Back Threshold, locked at 33%). Rests on the left on first load. Count and Sub aren't drawn by the Pendulum itself; the Beat Counter shows them.

(Box-Dots, one box per beat with subdivision dots inside, was removed 2026-09-26: the Beat Counter covers what it showed. It's in git history before that date.)

The Spinner (a half-circle turning half a turn per beat, 2026-09-27) was removed 2026-09-28 after device testing, Karaoke taking its place; a saved Spinner or Shapes choice loads as Karaoke. Its code and settings are in git history (`SpinnerAnimation.tsx`, `spinnerLook.ts`).

Animation 2: Bounce, originally Karaoke (2026-09-28 from wireframes; `KaraokeAnimation.tsx`). Counting syllables: a rounded box for the beat, then "&" (Sub 2), "le li" (Sub 3) or "e & a" (Sub 4; "e & ah" until 2026-10-12). A karaoke ball bounces onto each item exactly as its click sounds, landing on the box's flat top for the beat. Its path is split at the subdivision's fractions of the beat and driven by `BeatProgress`, and each hop is a parabola that is higher for a longer hop in time. The box holds the count number (Count 2+; on 1 the digit and the box's border are in the downbeat ink) or a heart (Count off). On each beat click the box squashes under the landing ball -- up to 14% flatter, standing on its bottom edge -- and springs back with a quick damped wobble, within 60% of the beat; the ball rides its top as it takes off. (Soft Pulse and Lub-Dub pumps were tried and removed the same day.) With Swing (Sub 2/4) the short syllable of each long-short pair is italic, in parentheses: `1 (&)`, `1 (e) & (a)`. On Stop the ball hops home to the first box.

The whole bar shows: every box numbered, each followed by its syllables, in rows centered left to right. The syllables are evenly spaced (Swing too) by the widest one the Sub has plus **Item Gap** (12 design units, `KARAOKE_LOOK` in `karaokeLook.ts`; a 0-40 Settings > Advanced > Animations > Bounce slider until locked 2026-10-12: the space between neighbouring items' edges, box to syllable and between beats too), so "le li" packs tighter than "(e) & (a)" -- until 2026-09-28 every item was a box-width step apart whatever the Sub. A beat's box and syllables never split across rows, and the number of rows is whichever makes the bar biggest in the frame, with the beats spread evenly (4 beats go 2 + 2, never 3 + 1). Only the first row has room above it for the ball; on lower rows its hop can pass over the row above. With Count off it's a single beat: the heart box and its syllables. With a Count the Beat Counter hides (same information). Everything after the ball in the bar is dimmed, lighting as it lands; with Sub off the ball bounces box to box. (It began as a Show All Counts option beside a one-beat-per-line layout -- the box's number changing each beat -- which was removed the same day, along with its Swing Spacing option (Even / By Timing) and the Ball with Sub Off and Light Syllables switches, now always on.)

**Wrap-Around Distance** decides each hop that goes left (to the next row, or back to the start of the bar): if the ball would move left by more than this many px it wraps round instead -- it carries on right, off the frame's edge, and comes in from the left edge onto its target (a second ball, one view-width back, slides in as the first slides out); shorter ones just hop back. 0 = always wrap, the maximum = never. Default 160px. (It replaced a Hop Back / Wrap Around picker; a Scrolling Line option before that, the line sliding left under the ball, was too hard to follow while playing.) With Count and Sub both off the hop is zero distance, so the ball bounces in place on the box.

Item Gap and Wrap-Around Distance (160px) are locked in `KARAOKE_LOOK` (`karaokeLook.ts`); they were Settings > Advanced > Animations > Bounce sliders until 2026-10-12.

## Play Button 
In the center of the BPM Dial (since 2026-09-30; it was at the end of the BPM row before). A flat circle in the accent fill with a crisp ring (3px, with a 3px page-colored gap, in the strong accent shade), so it's obviously the primary button; pressing it sinks it 2px and squishes it 2%. 80px across (`--play-size`; a Main Layout setting until 2026-10-06).

**- and +** (in the dial's top corners): bold glyphs in the BPM number's color inside outlined circles. Since 2026-10-04 all four corner buttons share one look -- the same diameter, a 1px accent ring and the page's own background (Tap had a pale accent fill, and volume a grey ring and its own size, until then; Tap keeps the pale fill while it's grown into a tap session's rectangle); the speaker icon keeps the gear's grey, Tap's label the text color. (Bare glyphs until 2026-10-01.), with a touch area 12px bigger than the circle so a slightly-off tap still lands on the button rather than on the dial. Hold to skip M.M. values (see CLAUDE.md). Their sizes and position are the locked layout tokens (see Main Screen). (The pill-shaped rocker and the Plain -/+ look test were removed 2026-09-30.)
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
Tapping happens on the Tap button in the dial's bottom-left corner (since 2026-10-06; bottom-right 2026-10-01 to 10-06, bottom-left on 2026-09-30, the dial's center before that), on the main screen; there is no sheet or Undo -- the app has one live BPM. Logic in `src/bpm/tapTempo.ts` (`TapSession`, pure) and `src/bpm/useTapSession.ts` (timeout, UI state, owned by MainScreen). Aimed at finding the rough tempo of a steady recording (a pop song, usually around 120), so it's deliberately simple:

- **Algorithm:** an EMA (the only one since 2026-10-06; a plain Average of the last few gaps was offered beside it for beta testers, and was the default until 2026-10-01). It works on gap *lengths* (ms), not per-gap BPMs, so a late tap followed by an early one cancels out, where averaging BPMs reads high (99.7 and 150 BPM around a true 120 gave 123). Tap times are the events' own sub-millisecond timestamps (`e.timeStamp`, pointer or key), kept as floats throughout; only the BPM that's set is rounded (and clamped to 40-240).
  - 60000 / an exponential moving average of every gap in the session, seeded with the first (`TAP_EMA_ALPHA`, 0.20: the weight of each new gap; a 0.05-0.9 Settings > Advanced > Tap Tempo > EMA Alpha slider until locked 2026-10-12).
  - No outlier handling: aimed at the rough tempo of a steady recording, where a stray tap only nudges the estimate.
- **4 taps** (3 gaps; `TAP_MIN_TAPS`, a Minimum Taps setting until 2026-10-06): nothing changes the app's BPM until this many taps; from then on every tap sets it, and the ring flashes once on the first. Stopping before this changes nothing.
- Taps faster than 240 BPM (a double bounce) are dropped as mistaps.
- **Ending:** no tap for 1600ms (`TAP_TIMEOUT_MS`, a Timeout setting until 2026-10-06 -- just longer than a 40 BPM gap of 1500ms, so every tempo can be tapped), or any press outside the Tap button (Start/Stop, -/+, the BPM number, the pills, the dial, Settings...) -- a capture `pointerdown` listener ends the session before that control acts. A session that set the BPM keeps it, so "tap, then Start" starts at the tapped tempo. A running metronome keeps playing and follows the tapped BPM.
- **UI:** during a session the button grows from its corner, up and to the right, into a rounded rectangle (200 x 100, 16px corners; `--tap-active-*`) -- a bigger target, and the sign a session is on -- and shrinks back when it ends. A toast above it counts down ("3 more to set BPM", "2 more...", "1 more..."), then says "Taps now updating BPM" and the button's border turns Strong; the toast goes when the session ends. Each tap flashes the button.
- Each tap plays the high 3000Hz "ping" (separate from every Click Sound, not affected by the Filter), on pointerdown, with a click-tied resume() for iOS. Keyboard: `T` taps (it used to be Space, which is now Play/Stop); any other shortcut ends the session.
- Every tap logs a `[tap]` line to Info Logs (event, taps to go, the gap's BPM, the EMA's unrounded BPM and the BPM) for tuning the settings on a device.
- History: on 2026-09-24 a beat-based timeout and a live Avg/EMA readout under the BPM number were tried and removed. Before that, a session ran in phases (anchor on K agreeing intervals, refine with an EMA, recover missed/extra taps, re-anchor on agreeing outliers) with progress dots on the Tap button, which fingers covered. Replaced by the plain average to see whether it's good enough for the main use case; `git log -- src/bpm/tapTempo.ts` has the old version.

## Keyboard Shortcuts
For a desktop browser or a tablet with a keyboard: Gmail-style single keys (Space or P = Play/Stop, T = Tap, J/K, -/= or the up/down arrows = BPM -1/+1 (with Shift = skip MM marks), digits open the BPM Keypad with that digit typed, C/S/D/G = pattern, W = Click Sound (with a toast above the Click button), [ ] = volume, A/Shift+A, the left/right arrows or H/L = animation, Z = Theme (Light/Dark/System, with a toast), R = check for an update, or Reload when the new-version banner is showing, `?` = the shortcut list, `,` = Settings, Esc = close the shortcut list or end a tap session). Inside Settings the arrows (or vim's h/j/k/l) move between rows (and through the Color swatches), right/Enter opens a row, left/Esc goes back a page, Esc on the top page closes. Settings > Keyboard Shortcuts turns them off (default on; the Keypad's and Settings' own keys keep working) and has a "View Shortcuts" row. Hints -- the keyboard panel beside the card in a wide desktop window, and key names in hover tooltips (a "?" button beside the logo was removed 2026-10-11) -- show only where a mouse/trackpad or a real keypress has been seen, and always (the Show Hints toggle was removed 2026-10-11). Full keymap, scoping rules and rationale: `docs/keyboard-shortcuts-spec.md`; the registry is `src/keyboard/shortcuts.ts`.

## Volume
The volume button in the dial's bottom-right corner (since 2026-10-06; bottom-left 2026-10-01 to 10-06, bottom-right on 2026-09-30; a speaker, switching to a filled muted icon at 0; `VolumeButton.tsx` -- it was in a footer row under Click until 2026-09-30, beside the gear, which moved to the top row). It opens a vertical volume slider above it, which stays open until a tap lands anywhere else (that tap still does what it landed on) or Esc. The slider moves in 2% steps (each arrow key moves one; Volume Step, a setting until 2026-10-06). (On an iPhone the label used to keep showing the last value, e.g. 6%, after a drag reached 0% until the finger lifted: WebKit skipped drawing that change. The pop-up now nudges a repaint one frame after each change.) **Double-tap the speaker button, or the slider, to mute**; double-tapping again while muted goes back to the volume it had before the mute (a double-tap on the speaker also leaves the pop-up as it was before the first tap -- from closed it flashes open for a moment, so a single tap never has to wait) (remembered while the app stays open; with nothing remembered, 50%). The first tap of a double-tap still moves the volume for a moment, since a tap sets it right away. Its size and position are the corner buttons' (see Main Screen).

## Themes
Two independent settings: **Theme** (Light, Dark or System -- System follows the OS; keyboard `Z` cycles them) and **Color** (which palette is active). Every Color defines its own Light and Dark pair, so any Theme/Color combination works.

**Settings > Color** (2026-10-04): five hues -- Rose, Emerald, Sky, Violet, Magenta -- in Soft or Rich (`src/settings/explorerPalettes.ts`; background in `docs/color-candidates.md`). Until then it listed 30 (12 hues x Soft/Rich plus 6 hand-tuned Classics such as Apricot, the old default).
- **Color Intensity** (Settings > Advanced) -- Rich (default; deeper, more saturated) or Soft. It applies to both areas. (A Rich Colors switch until 2026-10-17.)
- **Animation Area** and **Main Area** -- a row of 5 swatches each, both always shown, each titled with its pick. Defaults: Rose animation area, Violet main area. A pick changes only its own area. The animation area's Color works through a `data-anim-hue` attribute on the animation frame that re-declares only the colors the animations use.
- The Settings row shows e.g. "Rose · Violet, Rich" (animation area first, as on screen; one name when they match).
- A Color saved before 2026-10-04 carries over as the nearest of the five, keeping Soft/Rich (a Classic becomes Soft); the old default, Apricot, takes the new defaults.

People pick from this fixed set; there are no free-form colors. That's what lets every Color x Theme x animation-Color combination be checked for readability ahead of time (`npm run audit:palette`, 200 combinations) instead of at runtime.

How it's built: every Color is generated in code from one recipe (`explorerPalettes.ts`); `npm run palette` turns them into `src/palette.generated.css` (plain custom properties, no `light-dark()`), and components only read semantic CSS custom properties from it -- adding a Color means adding one hue to `HUES`, not touching component code. The authored tokens are `--bg`, `--surface`, `--text-primary`, `--text-secondary`, `--accent` (fills/strokes), `--accent-muted`, `--border`, plus the Light/Dark-independent glow `--highlight`/`--highlight-soft` (Box-Dots/Orbit "active" glow, also the Settings swatch). The tokens that must meet a contrast bar are *derived* by the generator: `--accent-text` (the accent as text/icon ink), `--on-accent`/`--on-highlight` (labels on filled controls), `--inverse-accent`. Small aliases in `index.css` name roles: `--inverse-bg`/`--inverse-fg`, `--track`, `--tick-major`/`--tick-minor`, and the `--anim-*` set the three animations read. See `docs/color-audit.md` for the full token/usage/contrast audit.

Theme and Color are main settings: Advanced > Restore Defaults doesn't change them. (History: until 2026-09-23 the animation's Color was Settings > Advanced > Animations > Animation Color -- Match, Partner or any Color -- and the generated palettes were only in a "Color Explorer" beta with voting; a saved "Partner" choice carries over as the partner Color with the switch on.)

## App Settings
A bottom sheet opened by the gear button in the top row's right corner (or `,`). Every change applies and saves immediately; the header's ✓ just closes it. (Click Sound and Animation moved to the Sound and Visual sheets 2026-09-30, and Button Layout -- Start/Stop left or right -- was removed, since Start/Stop is now in the dial's center.) Top-level rows:
- **Add to Home Screen** -- the install steps (see Install help; "Install App" until 2026-10-25); hidden when running from the Home Screen.
One page, no sub-menus (2026-10-17: user testing found drilling down confusing; Theme, Color, Stay Awake and Keyboard Shortcuts were each a page before):
- **Theme** (Light, Dark, System chips), then the **Animation Color** and **Main Color** swatch rows (see Themes). (Under an Appearance heading on 2026-10-17 only.)
- **Stay Awake After Stop** (2026-10-13; in Advanced since 2026-10-17) -- 5 / 10 / 15 min or Phone (default 5; 30 was cut 2026-10-17 to keep the choices few). The screen always stays on while playing (Screen Wake Lock API, `src/pwa/screenWakeLock.ts`); after Stop it stays on this long, then the phone's own Auto-Lock takes over. That explanation is behind an (i) next to the heading (`InfoHeading`, settingsParts.tsx), not always on screen.
- **Keyboard** -- Keyboard Shortcuts On/Off (default on) and View Shortcuts; only shown where a keyboard is likely (a mouse/trackpad, or a real keypress seen), since it means nothing on a plain phone. See Keyboard Shortcuts above.
- **Advanced** -- one page (accent-colored header band with a small "ADVANCED" label): Audio (Click Level sliders, Treble Reduction), Appearance (Color Intensity: Rich or Soft for both areas), Stay Awake After Stop (above), and a Restore Defaults page, one level down as a double check. Until 2026-10-17 it was a menu of Audio, Audio Session, Debug and Backup & Restore pages; the developer tools moved to the Debug Overlay.
- **Check for Updates** button and the build ID at the bottom.

Volume isn't in Settings -- it's the dial's volume button. There is no Tap Click on/off toggle: Tap Tempo's ping always plays.

## Debug Overlay (2026-10-17, developer only)
Double-tap the logo (top-left), or press `~`, to open or close it (temporary triggers). It runs from the top of the logo down to the BPM row (the BPM and Sound pill stay visible; never into the Dynamic Island), with swipeable pages, also reachable from tabs along its top, and reopens on the last page used:
- **Logs** -- Info Logs, newest at the bottom; Share (a `.txt` file: AirDrop to a Mac, Save to Files), Copy, Clear, and Console Debug Logging.
- **Queue** -- the Count/Sub/Groove change queue's timing, and the BPM Gesture Overlay switch (fka Debug Drag Overlay), which draws on the dial and stays on after closing.
- **Backup** -- Backup & Restore.
- **Tips** -- each one-time tip, what it is, and how many times it has shown, with Reset Tip Counters.
- **Session** -- live audio state, session type and suspend/resume buttons, the temporary "First click after a resume" slider (saved), and recent audio events (from the Dynamic Island investigation, docs/dynamic-island-investigation.md).

The Volume Debug Overlay was removed the same day (its bug was resolved).

## Install help (2026-10-09)
The app is meant to run installed (Home Screen, full screen, offline), so it tells people how, depending on where it's open (`src/pwa/installContext.ts`: installed, iOS Safari, another iOS browser, an app's built-in browser, Android, desktop). Installed, none of it shows. No screenshots or video for the beta: steps with small drawings of the real Share, ⋯/⋮ and Add to Home Screen buttons.
- **Wording (2026-10-25):** on phones it never says "install", "app" or "web app" -- to someone non-technical those sound like the App Store. It says **Add to Home Screen** (the label of the item they'll tap in Safari's share sheet) and calls the browser copy the **website**. Desktop keeps "install", which is what Chrome's own button says.
- **Settings > Add to Home Screen** -- the permanent home. Starts with **What does this mean?** (a website now; its own icon, no App Store, nothing to buy or sign up for; full screen, offline, turns sideways), then this device's steps, a big **I've added it** button (iOS, and Android without Chrome's dialog), the other platforms' steps (for helping a student with a different phone), then "Good to know": open it once online after adding it, settings start fresh on the Home Screen, the silent switch mutes it on iOS 16 only, updates come through the banner, remove it like any app. Where the browser offers its own install dialog (Chrome/Edge/Samsung's `beforeinstallprompt`, captured in `main.tsx` before React mounts), an Install button opens it.
- **Install guide** (`InstallGuide.tsx`, pictures in `installPictures.tsx`, 2026-10-25) -- what the strip opens in iOS Safari: one screen under the strip that scrolls. Pinned at its top: the title, ✕, and a one-line summary of every tap (`⋯ › Share › scroll › Add to Home Screen › Add`; without ⋯ where Share is in the toolbar), sized to stay in the part of the page that shows above Safari's share sheet (~115px), so the sequence is always in view. Below: one line of what it means, a tip to scroll the step you're on to the top, then the steps as a timeline -- a numbered circle per step joined by a vertical line, a big **Step n of 4**, a few words and a picture -- with gentle snapping that settles a step just under the pinned header. Steps: 1 Tap ⋯, then Share · 2 Scroll down, tap Add to Home Screen (scrolling Safari's share sheet gets there, no View More needed -- found on an iPhone) · 3 Tap Add, leave Open as Web App on · 4 Open the tiger on your Home Screen, then close this Safari tab. Then the big **I've added it** and **Trouble?** (no ⋯: tap Share; not in the list: View More or Edit Actions; "Your screens look different?" switches to the other set; More help opens the Settings page). **Did it work?** -- adding a copy leaves Safari, so if the page was hidden while the guide was open, it asks on return (Yes, it's there / Not yet); Yes marks it like "I've added it". A sideways one-step-at-a-time card came first (same day) and didn't work on a device: any touch on the page, a swipe included, closes Safari's ⋯ menu. The pictures are drawn close-ups of Safari's buttons with a ring on the one to tap, in the theme's colors, matched to a real iPhone on iOS 26.2 (the share sheet's list has its icons on the left) -- not screenshots, and never a whole screen with an arrow (iOS 26 has three toolbar layouts). Which set: Safari 26+ on an iPhone gets the ⋯ menu and the left-icon list; Safari 16-18 the toolbar Share and the old list; an iPad always Share in the toolbar (`Version/` in the user agent -- Safari 26 freezes the OS number at 18_6). Settings > Add to Home Screen keeps the written steps for every platform, with a "See the steps with pictures" button in iOS Safari.
- **Duplicate copies:** iOS lets the same site be added more than once, each copy with its own storage, and a website can't learn that a copy exists. So the website's guard is the post-install screen (reached through "I've added it" or "Did it work?"), and the welcome says "See two tigers on your Home Screen? Press and hold the extra one to delete it."
- **The website's amber frame and strip** (`BrowserStrip.tsx`, the frame in `index.css`) -- in a phone or tablet browser only, so the website can't be mistaken for the Home Screen version (a tester ended up back in the Safari tab thinking it was the app). A 3px amber border round the screen and a 30px strip at the top, one fixed amber for every Color and theme, outside the palettes. The strip says **Website version · Add to Home Screen ›** and opens the install guide in iOS Safari, the Settings page above elsewhere (on Android with Chrome's dialog available, the dialog); in an app's built-in browser **Can't add from here · Open in Safari ›**; once marked, **Website version · It's on your Home Screen**. It never goes away: its job is saying where you are. Top, not bottom: the bottom is the thumb zone, and iOS 26's floating toolbar is there. It replaced the 3-session "Add to your Home Screen" banner (2026-10-09 to 10-25).
- **Post-install screen** (`PostInstallScreen.tsx`) -- after **I've added it** (or Android's `appinstalled`), saved as `installMarkedAt`, every visit to the website opens to "EasyTiger is on your Home Screen", with the icon, "You can close this Safari tab", **Use the website anyway** (this visit only) and **Not on your Home Screen? Show the steps again** (clears the mark). Safari can never learn whether the app really was added, hence both links. It stops a running metronome, since it covers Play/Stop.
- **First-launch welcome** (`WelcomeCard.tsx`) -- every Home Screen copy's first launch on a phone or tablet (its storage starts empty on iOS; saved state from before 2026-10-25 counts as seen, so existing users never get it): "You're all set", open it from the Home Screen from now on, "Getting ready to work offline… keep the internet on" until the service worker is ready, then "Works without internet now" (this replaced the "Ready to work offline" toast, removed 2026-10-25, which showed on any first visit, website included), and on iOS before 18.4 (where the wake lock silently does nothing) a note to lengthen Auto-Lock. One Start button.
- **Desktop panel** (`DesktopPanel.tsx`; one column since 2026-10-12, from the user's mockup) -- in the left gutter beside the card, when the window is at least 1040px wide (room for a column next to the 480px card): the tiger logo and "EasyTiger Metronome" in Bree Serif, then "Designed for Teachers", "Made for your phone" with a QR code of the site (always dark modules on a light tile, for scanning -- off-white tinted toward the surround in Light, grey in Dark; `qrcode-generator`, loaded only here) and "Or install it on this computer" where the browser can prompt, and, whenever shortcut hints show, "Also great on computers" with "> press ? to see them all", which also opens the list. (Until then: the install column on the left, a keyboard column on the right with a big "Press ?" keycap, and the name in Offside in the page's top-left corner.)
- **Browser tab on a phone** (2026-10-09) -- sized to the height with the toolbar showing (`--app-height` is `100svh` there; see CLAUDE.md's viewport section), so Safari's bar doesn't cover the dial. In landscape the toolbar and tab bar take about a third of the height and can't be hidden, so instead of the landscape layout the app shows "Turn your phone upright -- landscape works once EasyTiger is on your Home Screen; turn upright and tap the amber strip", with a big Stop while playing (`BrowserLandscapeNotice.tsx`, CSS-only: phone landscape + `display-mode: browser` + a touch screen). The installed app, iPads and desktop keep their layouts.
- Info Logs records `[install] context=...` at startup, so a tester's logs say whether they're in the installed app.
- The Debug Overlay's Tips page shows and resets the install mark and the welcome. In dev, `?installContext=ios-safari` (or `installed`, `android`, ...) pretends to be there.
- Not yet checked on a real device: any of it (iPhone Safari's steps on iOS 16-26, the strip's look and iOS 26's status-bar tint, Android's Install button, an app's built-in browser, the welcome's offline line).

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
