import { ChipRow, type Chip } from '../../mainScreen/ChipRow';
import { LookToggle } from '../../settings/settingsParts';
import {
  describeKaraokeLayout,
  KARAOKE_COLOR_OPTIONS,
  setKaraokeColors,
  setKaraokeGridDebug,
  useKaraokeColors,
  useKaraokeGridDebug,
  useKaraokeLayoutInfo,
} from '../karaokeDebug';

const COLOR_CHIPS: readonly Chip<(typeof KARAOKE_COLOR_OPTIONS)[number]>[] = KARAOKE_COLOR_OPTIONS.map((v) => ({
  value: v,
  label: v === 'now' ? 'Now' : v,
}));

// The Karaoke page (2026-12-17): the Karaoke Grid switch, which draws the
// animation's invisible layout grid over it (stays on with this overlay
// closed), and the layout's numbers, live.
export function KaraokePage() {
  const on = useKaraokeGridDebug();
  const info = useKaraokeLayoutInfo();
  const colors = useKaraokeColors();
  return (
    <>
      <div className="settings-swatches">
        <h3 className="settings-swatches__title">Colors (look test)</h3>
        <ChipRow label="Karaoke colors" chips={COLOR_CHIPS} selected={colors} onSelect={setKaraokeColors} />
      </div>
      <p className="settings-hint">
        Now: each beat its own hue. A: stopped accent outline; sung beats alternate downbeat and lit-beat colors. B:
        stopped as A; sung lit-beat color alternating with a shade of it. C: stopped outlines alternate accent and ink;
        sung as A. D: stopped ink outline; sung alternates accent and lit-beat.
      </p>
      <LookToggle label="Show Karaoke Grid" on={on} onChange={setKaraokeGridDebug} />
      <p className="settings-hint">
        Draws Karaoke&rsquo;s layout over the animation: blue cells, the ball&rsquo;s row (grey), the rows under each
        line for the reflection and the next line&rsquo;s hop (yellow) and the margins in px (red). Stays on with this
        overlay closed.
      </p>
      <pre className="debug-overlay__karaoke">
        {info ? describeKaraokeLayout(info).join('\n') : 'Show the Karaoke animation to see its layout.'}
      </pre>
    </>
  );
}
