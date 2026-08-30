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

Animation 1: Pendulum. Pivot point is at the bottom, like a mechnical metronome. Click sound sync to far left and right motion. If Click Count is 2+ the count numbers are displayed next to the pendulum when it reaches it's max swing point.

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

## Tap Tempo Algorithm
Exponential moving average (EMA) algorithm. Default alpha .20 and expose in App Settings > Advanced (see below)
See docs/Implementation.md for details

## Footer Row
This includes a standard Gear Icon that opens App Settings Sheet.

## Themes
Dark and Light mode, and Auto/System. Themes should have small set of semantic color fields that be configured and swapped. Details TBD.

## App Settings
- App Volume: Slider. Use standard Speaker icon to the left. If volume set to 0 (Mute) Speaker icon should change to muted version.
- Theme: Light, Dark, System/Auto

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