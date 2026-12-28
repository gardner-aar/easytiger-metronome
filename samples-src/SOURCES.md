# Where the click samples come from

All six are from the [Versilian Community Sample Library](https://github.com/sgossner/VCSL) (VCSL), which is
[CC0 1.0](https://creativecommons.org/publicdomain/zero/1.0/) (public domain dedication: no credit or royalties
required). Chosen by ear 2026-12-28 to replace the earlier sounds, which couldn't be redistributed.

Each file here is the VCSL recording mixed to mono at 48 kHz, pitch-shifted by resampling, and given a faster
exponential decay. `npm run samples` then makes the shipped files in `src/audio/samples/`.

| File | VCSL recording (`Idiophones/Struck Idiophones/`) | Pitch (semitones) | Added decay |
|---|---|---|---|
| `wood-act.wav` | `Claves/Claves1_Hit_v1_rr1_Mid.wav` | +3 | 120 dB/s |
| `wood-main.wav` | `Woodblock/wood_click_pp_rr1.wav` | -4.5 | 270 dB/s |
| `wood-sub.wav` | `Woodblock/wood_click_mp.wav` | -5.75 | 210 dB/s |
| `metal-act.wav` | `Cowbells/Cowbell2_Normal_v2_rr1_Mid.wav` | +1.75 | 30 dB/s |
| `metal-main.wav` | `Cowbells/Cowbell1_Hit_v4_rr1_Mid.wav` | +0.75 | 150 dB/s |
| `metal-sub.wav` | `Cowbells/Cowbell1_Hit_v3_rr1_Mid.wav` | -1.75 | 150 dB/s |

The wood files start 1.8 ms before the strike reaches half its peak (1 ms fade-in): the woodblock recordings have a
faint tick about 10 ms before the real strike, which would have made every click sound late.

A new sample needs a license that allows redistributing it as a file. Sounds bundled with a DAW usually don't.
