# Spec - Transitions of Click/Drum Groove Audio and Visuals

Date created: 11 Sep 2026

## Goal
When user changes BPM, Count, or Subdivision/Swing while the Metronome is running the transitions of the audio and visual patterns need to be musically useful and consistent. 

When the Metronome is not running (sounding), then visual changes should take effect immediately, if any. By definition there would not be any audio changes (e.g. new Drum Beat) to go live in this case (metronome Stopped).

## Click / Drum Groove Audio is Top Priority
The timing of the audible Click or Drum Groove must always be accurate. Animations can lag a little occasionally, but audio must never get off.

### Click Sound Transitions 
**Count** - When user changes Count, this should be queued and go live on the next beat. Whenever Count actually changes (either direction, expansion or compression), the cycle always resets to beat 1 on that next beat -- matching the Drum Groove rule below, and consistent between both modes rather than having Click's Count follow separate continue-vs-reset rules depending on direction/cursor position.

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
(Superseded 12 Sep 2026 -- see revision below. Original approach: a single toast banner at the top of the screen reading "{PREV} > {NEXT}", bright while queued and muted once live. On-device testing found this visually confusing -- disconnected from the actual control the user just tapped, and not obviously tied to how long the wait would actually be.)

Instead, feedback lives on the control itself. (Written when these controls lived in Config Sheets; since 2026-09-13 they're the main screen's pattern row -- see the note after the Implementation paragraph.)
- The moment a control's new value becomes the scheduler's pending target, that control (its whole row/button, not just the checkmark) gets a slow pulsing ring, and a small "Queued" badge floats up and fades out over it once -- a quick acknowledgment of the tap.
- The pulse keeps going for however long the wait actually takes (a fraction of a beat up to just over one, depending on BPM/Subdivision) and stops the instant the change actually goes live -- there's no separate "applied" flash, the pulse simply stopping *is* the "it's live now" signal.
- If the user changes their mind again before the first change lands, the newly-tapped control becomes the one pulsing; the previous one just stops (see usePendingTransition.ts).

Implementation: `usePendingTransition.ts` polls the scheduler's pending `{from, to}` each frame; `ClickConfigSheet`/`DrumsConfigSheet`/`SoundConfigSheet` each diff `from`/`to` on their own relevant field(s) to decide which control (if any) is the pending target, and pass that down to `SelectList`'s `pendingValue` prop or a plain `isPending` boolean. The pulse is `pendingPulse.css`'s shared `.pending-pulse` class; the floating badge is `QueuedBadge.tsx`.

**Since 2026-09-13 (until 2026-09-30):** the Config Sheets are gone. `PatternControlsRow.tsx` diffs `from`/`to` for the Mode, Count, Sub (subdivision + swing together, as one list) and Groove buttons. The button itself shows `QueuedFill.tsx` -- a fill sweeping across it, timed to `getPendingEta()` so it lasts as long as the actual wait -- and, if its list is open, the pending row in `SelectList` still gets the pulse and one-shot "Queued" badge above.

**Current (since 2026-09-30, the "big buttons" layout):** the pattern row is gone too. `soundPending.ts` does the `from`/`to` diff once, per control (mode, count, the Sub label -- subdivision + swing as one choice -- and groove). The **Sound pill** (`BpmSoundRow.tsx`) shows `QueuedFill.tsx` while anything is pending, and in the open **Sound sheet** (`SoundSheet.tsx`) the pending chip (`ChipRow.tsx`) or Groove row gets the `.pending-pulse` class. (The one-shot "Queued" badge only came with `SelectList`, which the sheet doesn't use.)
