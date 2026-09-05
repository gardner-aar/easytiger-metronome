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
- Animation area - Most of top-half of app height
- Play Button Row - Also has button for Sound Mode - either Click or Drums. Shows mode name and summary of mode config and chevron to open Mode-specifric Config Sheet.
- BPM Dial - Most of the bottom-half of app height
- Footer row - just App Settings (Gear Icon) button on right side

## Config Sheets 
These slide up from the bottom and can be swiped or tapped back down.
When the slide up, the Start/Stop button should move up if needed so that it is always visable/tap-able. 
Also the App BPM display number should move up from the center of the Dial to above the Sheet in the center of the app screen so that user can always see current BPM.

### Click Config Sheet
At the top is a mode selector: Click or Drums
Allows user to select Count and Subdivision values, as well as a Swing mode toggle.
Main UI is a grid/table. Beat Count is across the top. Values are "-" for null, 2, 3, 4
Subdivision are the rows going down. Subdivision always uses "@" as a prefix: @- (null), @2, @3, @4 
Cells show number of subdivisions as circles. Circle size is proportional: @4 is half the size of @2 circles.
At bottom are row of selectable pills of pre-defined Click sound types, they can scroll left and right. To start just 3: Mellow, Normal, Bright.

### Drums Config Sheet
At the top is a mode selector: Click or Drums (Drums is selected on this sheet)
Selectable list of pre-defined Drum Grooves:
- Pop/Rock: 
- Slow Blues
- Shuffle
- Jazz Swing
- March
- Waltz

For now all of these use the same electronic drum kit sounds (kick, snare, hi-hats, ride cymbal). Here are the drum grooves/patterns:
#### Pop/Rock
Internally Count=4, Subdivision=2, Swing=off. 
Drum pattern is 1 measure/bar repeated:
HiHat = play on every subdivision (2 per beat)
Snare = count 2 and 4 (backbeat)
Kick = count 1 and 3

#### Slow Blues
Same as Pop/Rock except that subdivision=3 (HiHat matches)

#### Shuffle
Same as Pop/Rock but Swing is on so HiHat plays long-short-long-short pattern over and over. (2:1 ratio)

#### Jazz Swing
Count=4, Subdivision=2, Swing=on
Ride Cymbal plays: Spang-Spang-a-lang jazz swing pattern which in note terms is: 1 2& 3 4& repeated
Snare is count 2 and 4, 75% volume compared to Pop/Rock snare
Kick is just count 1, 60% volume

#### March
Count=2, Subdivision=2, Swing=off
HiHat = play every subdivision
Snare = every offbeat, the "and" of 1, 2
Kick = every beat: 1,2

#### Waltz
Count=3, Subdivision=off, Swing=off
HiHat = every count (1,2,3)
Snare = count 2 and 3
Kick = every count (1,2,3)


## Animation Area
Can swipe left and right to change animation.

Animation 1: Pendulum. Styled like a VU meter from old stereo/mixing equipment: the rod's pivot point is never actually shown -- the rod is drawn only down to a static horizontal seam line (inset from the screen edges), as if the pivot mechanism were hidden below a meter's face plate. Click sound sync to far left and right motion. If Click Count is 2+ the count numbers are displayed next to the pendulum when it reaches it's max swing point. The visible area (from the top of the arc down to the seam) is centered vertically in the Animation Area. Pendulum Arc Width defaults to 100% (wide). Rod rests on the left side on first load (not centered).

Animation 2: Box-Dots. One rectangle ("beat box") per Count position, centered in the Animation Area, laid out left to right. The box for the beat currently in progress thickens its border (bright orange) and fills with a pale orange background for that beat's full duration; unlit box borders stay the same dark outline used elsewhere in the app. If Subdivision is 2+, dots are shown inside each beat box -- one per subdivision click, always visible at a mild orange even when not sounding -- and the dot for whichever click is currently sounding lights up bright orange with a halo ring (mild orange) around it that lingers briefly as it fades out. If Subdivision is off, a single thin, sharp-edged hyphen (75% of the box's width, no rounded ends) sits centered in the box instead, animating the same way (halo included) so there's still something to watch, but reads as clearly distinct from an actual subdivision dot. If Count is also off (a single box, no subdivision at all), the box and hyphen still flash on every beat even though neither the box index nor the subdivision index ever changes -- otherwise this specific combination would show no per-beat animation at all beyond the very first beat. If Swing is on (Subdivision 2 or 4), the dot pairs render as long-short dash/dot pairs instead of even dots, matching the 2:1 timing ratio. If Click Count is 2+, the count number is displayed above whichever beat box is currently active, in large text. Settings > Advanced > Beat Box Scale (0.0-2.0) grows the box (and its dots/dash) one step per Count level below the Count=4 baseline -- Count=3 is one step, Count=2 two steps, Count=Off three steps -- clamped so it can never grow a box, or a row of them, outside the Animation Area. Subdivision never affects box size, only what's drawn inside it.

## Play Button Row
Big circle Start/Stop toggle button on right side.
It should have some 3D visual treatment so it is very obvious it is a primary button.
Uses standard Play Triangle and Stop Square icon, not text labels.
Stopping Metronome resets Count and Subvidision (if they are 2+) or Drum Groove, depending on Sound Mode.

On the left there is a wide pill button that is the Sound Mode config (Click or Drums). It opens the appropriate config sheet, sliding up from bottom.

## BPM Dial
This is a focal point of the app. UI element was inspired by physical and virtual thermostat dials.
It is not a complete circle. There is a gap at the bottom. The main reason is so user doesn't have to drag their finger all the way around to reach all of the BPM values.
BPM range is 40 (left side) up to 240. Tick marks are MM values. Text Label frequency and size will be based on what fits well for reading.
Tapping anywhere along the outter dial will set the App BPM to the nearest MM value.
User can drag the Thumb along the Dial to any BPM value.
The current BPM value is displayed in large type in the center of the Dial.
Below that are 2 buttons: - (minus) and + (plus). These decrement and increment BPM respectively by 1.
Below that in the gap between the dial end points is a "Tap" button for a standard metronome Tap Tempo feature. (spec below)
Tap the BPM number to open Keypad to enter BPM by typing the full number.

## BPM Keypad Sheet
See `docs/wireframe - bom keypad sheet.png`
Numeric BPM entry keypad as a bottom sheet. Match behavior especially for pointer-event details — they are there to fix real bugs.

BPM Entry Text Box uses 3 underscore characters ___ to indicate it's empty and ready for input. Each typed digit replace an underscore from right to left in the display (like a physical calculator).

**Key grid** 
Order from top to bottom row: `1 2 3 / 4 5 6 / 7 8 9 / Clear 0 ✓`. 

If user Pressed Check/Enter on BPM value outside app range (40-240 inclusive) then display Toast that says "Invalid BPM. Use 40-240."

Pressing Check/Enter with empty BPM Text Box is the same as canceling/closing the Keypad sheet.

**Digit keys and Clear fire on `pointerdown` with `e.preventDefault()`.** Immediate response, and preventDefault stops synthetic mouse events / focus / scroll from following.

**The check (commit) key is different: it fires on `pointerup`, and its `pointerdown` handler only calls `e.preventDefault()`.**
Rationale: committing closes the sheet. If commit fired on pointerdown, the sheet would unmount under the still-down finger and the subsequent up/click would "punch through" to whatever control is now under that point (the transport buttons). Commit on pointerup + preventDefault on pointerdown means the sheet closes only after the finger lifts, and no phantom press reaches the layer below. Do not "simplify" this to onClick.

**Digit entry — rolling 3-digit buffer:**
At 3 digits a new digit shifts the oldest out (typing `1 2 0 5` leaves `205`). No leading-zero special-casing; validation happens at commit.

**Clear** button empties/resets the BPM entry text box.

**Check/Enter button (`onKeypadSet`):**
- Empty buffer → treat as cancel: close the sheet, clear digits.
- `parseInt(digits, 10)` in `[40, 240]` → accept.
- Otherwise → **do not close**; show the toast (see above) and leave the digits so the user can correct them.

Always open with an empty buffer — never prefill the current BPM.

Cancelling BPM Keypad never changes App BPM.

## Acceptance checks
- Typing `1 2 0` then ✓ sets BPM to 120; sheet closes on finger lift, and no control beneath the check key activates.
- Typing `3 0` then ✓ keeps the sheet open, shows the red range toast for ~1.5s, digits preserved.
- Typing four digits leaves the last three.
- Reopening the sheet always shows `___`.
- Rapid ✓ / reopen cycles produce no stray toast and no BPM drift.


## Tap Tempo Algorithm
Exponential moving average (EMA) algorithm. Default alpha .20 and expose in App Settings > Advanced (see below)
See docs/Implementation.md for details

Each tap plays a distinct high-pitched click (a 3000Hz sine "ping", separate from the mellow/normal/bright metronome click sounds) so it's audible over whatever external audio the user is tapping along to -- can be turned off via App Settings > Tap Click.

A session is "live" from the first tap until roughly 1.5s pass with no further tap. While live, a small toast above the Tap button reads "Keep tapping...". Once the session ends, the toast changes to "Tap is set. Undo to X" (X = the BPM from before the session's first tap) for a few seconds, with Undo reverting to that BPM.

## Footer Row
This includes a standard Gear Icon that opens App Settings Sheet.

## Themes
Dark and Light mode, and Auto/System. Themes should have small set of semantic color fields that be configured and swapped. Details TBD.

## App Settings
- App Volume: Slider. Use standard Speaker icon to the left. If volume set to 0 (Mute) Speaker icon should change to muted version.
- Theme: Light, Dark, System/Auto
- Tap Click: Toggle. On by default -- plays the distinct tap click sound described under Tap Tempo Algorithm above.

### Advanced Sub-Section
This should be a button at the bottom of normal Setting options that goes to a sub-section/page. This page has a "back arrow" at the top.
- Tap Tempo Alpha - value for EMA (see above). Slider .10 to .90 by .05.

## Saved State
App should store/remember these parameters between using the app:
- Selected BPM
- Selected Animation
- App Volume
- Click or Drums settings
  - Click: Count, Subdivision, Swing, Click type
  - Drums: Grove name
- App Settings values

## Non-Features
These are things intentionally not included in this app (I tried some in prototyping phase):
- BPM/Click/Drums history or Undo
- Favorite/Saved BPM/Click/Drums or Song Set Lists
- BPM Ruler/Slider with zoom. Instead the main UI is now a Dial.