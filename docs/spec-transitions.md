# Spec - Transitions of Click/Drum Groove Audio and Visuals

Date created: 11 Sep 2026

## Goal
When user changes BPM, Count, or Subdivision/Swing while the Metronome is running the transitions of the audio and visual patterns need to be musically useful and consistent. 

When the Metronome is not running (sounding), then visual changes should take effect immediately, if any. By definition there would not be any audio changes (e.g. new Drum Beat) to go live in this case (metronome Stopped).

## Click / Drum Groove Audio is Top Priority
The timing of the audible Click or Drum Groove must always be accurate. Animations can lag a little occasionally, but audio must never get off.

### Click Sound Transitions 
**Count** - When user changes Count, this should be queued and then go live on the next beat.
- Count Expansion - this is when user select a Count value higher than current value.
- Count Compression - this is when user selects Count value less than current value, there are 2 types:
  - Next In Range - Current count (cursor) is under new Count (max) so it should continue in it's current cycle. Example: Count=4, cursor at beat 1 going to 2, user select Count=2. Continue as-is and this change will take effect at the next beat (when Count cursor hits beat 2).
  - Next Too High - Current count (cursor) is at or above new Count (max). In this case the current count needs to be reset back to beat 1. Example: Count=4, cursor at beat 3, user selects count=2 so cursor should not continue on to beat 4, rather it should be reset to beat 1 at the next beat/click moment.

**Subdivision** - When user changes Subdivision, this should be queued and go live on the next beat, for click audio and animations. This mean that even if the user tries to hit the Subdivision button right on a beat but is late by a few milliseconds, their change will still be queued for the next beat, even though the first Subdivision sound within the current beat likely hasn't been trigged yet. This applies to Swing toggle as well because Swing changes the Subdivision timing/visuals.

For both Count and Subvision/Swing, the user may make multiple selections before the next beat, during the queue period. If that happens, only the most recent selection will go live when the next beat occurs.


### Drum Groove Transitions
When user changes Drum Groove, this may change Count and/or Subdivision/Swing. These changes should queue up and go live at the next beat. When a new Drum Groove goes live it must always reset to beat 1 so the new Drum Pattern starts at its beginning point every time.

## Animation Transitions
The general rule is that the animation should sync it's visual changes to go live moment the click/Drum audio changes take effect, which is usually a little after the user taps buttons.

That said, there may be exceptions to this rule based on specific animations or transitions within an animation.

#### Pendulum (VU-Style meter)
Subvision tick marks will change on the next beat as appropriate. Count setting is only reflected in literal count number.

#### Dot-Boxes
Boxes (Count) and their dots/dashes (Subdivision/Swing) will change on the next beat as appropriate.

#### Shapes
Shape (Count) and tick marks (Subdivision/Swing) will change on the next beat as appropriate.


## UI to Signal Queue
When Click/Drum Groove changes are queued up, display a toast at the top of the screen that says "{PREV} > {NEXT}". Toast should have brighter bg color during the queue time and then change to more muted bg color when it goes live and disappear afer X msec (whatever is a good duration to be readable). 

PREV and NEXT labels are in the format "COUNT@SUB" that's used in the config sheet.

If new queue is created before old Toast disappears, the new toast should replace the old one right away.
