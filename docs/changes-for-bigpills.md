# Changes to Make after commit 5cb8406

## Main Screen / Animation Area
- Remove 'Visual' and 'Sound' labels above the large pill buttons. Keep 'BPM' label above BPM number display.
    - This means Caption Gap slider only impacts the BPM label
    - Let's add slider for "BPM" label/caption font size
- Swap positions of Vol/Speaker circle button and Tap circle button. This means the tap-large version (rounded rectangle) will expand to the left instead of the right.
- Make the minus and plus signs circle-buttons with the signs inside. They should look likt the small Tap button circle with the same 1px border, but instead of a fill color they should be transparent. The minus and plus symbols should be the same as they are now with the same color. 
    - Change Config Sliders for the Minus and Plus buttons as-needed. The Tap circle button and the new Minus/Plus circle buttons should always have the same diameter and border. 
- Right-Arrow icons in the Sound and Visual pill should be bigger and thicker. Expose these params as sliders in Advanced Settings
- Gear icon is too close to right edge; let's try centering that button/icon (and the '?' button on the other side) within their columns

## Visual Sheet
- Let's try 'Beat Count' as On, Off chips so that it matches the other controls in that sheet.
    - When Beat Count is ignored (Bounce), grey out the On Off chips but let the user change them
    - Reword the note under On Off to 'N/A becuase Bounce shows count already'
- We want the sheet content to be a compact as possible, while still being easy to scan visually. So let's remove all of the help text below the choices except for:
    - Keep swipe tip under Pendulum/Bounce chips
- Flash in Count 1 Color should be hardcoded off. Remove this setting entirely. 

## Sound Sheet
- reword 's=swing.' to 's=swing feel (long:short, 2:1)'
- 'Sub' section header should be spelled out fully: @Subdivision
- Click Sounds should be a drill down list
- Move Darken to Main settings in new section 'Sound & EQ'; this is the only setting in this section for now.

## Advanced Settings to make Default
- Main Layout
    - Top Row (Visual)
        - Visual Pill Height = 38px
        - Visual Pill Width = 58%
        - Visual Pill Text Size = 13px
        - Space Above and Below = 4px
    - BPM & Sound Row
        - Sound Pill Height = -16px (Possible bug: old default makes button look taller than BPM display text font; I like how -16px looks)
        - Sound Pill Text Size = 17px
        - Caption Gap = 4px (currently the gap above BPM row looks bigger than 4px, but this might get fixed as side effect of removing 'Sound' label; if not, please fix)
        - Play Size = 94px
        - Active Tap Width = 200px
        - Active Tap Height = 112px
        - Backdrop Dum = 40% (or whatever matches the other Settings sheets)

- BPM Dial
    - Space Above Dial: +12px
    - Space Below Dial -8px

- Tap Tempo
    - Algorithm = EMA

