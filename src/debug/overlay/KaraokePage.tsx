import { LookSlider, LookToggle } from '../../settings/settingsParts';
import {
  describeKaraokeLayout,
  KARAOKE_CUE_DEFAULT_MS,
  setKaraokeCueMs,
  setKaraokeGridDebug,
  useKaraokeGridDebug,
  useKaraokeCueMs,
  useKaraokeLayoutInfo,
} from '../karaokeDebug';

// The Karaoke page (2026-12-17): the Karaoke Grid switch, which draws the
// animation's invisible layout grid over it (stays on with this overlay
// closed), and the layout's numbers, live.
export function KaraokePage() {
  const on = useKaraokeGridDebug();
  const info = useKaraokeLayoutInfo();
  const cueMs = useKaraokeCueMs();
  return (
    <>
      <LookToggle label="Show Karaoke Grid" on={on} onChange={setKaraokeGridDebug} />
      <p className="settings-hint">
        Draws Karaoke&rsquo;s layout over the animation: blue cells, the ball&rsquo;s row (grey), the rows under each
        line for the reflection and the next line&rsquo;s hop (yellow) and the margins in px (red). Stays on with this
        overlay closed.
      </p>
      <LookSlider
        label="Next-Word Cue"
        value={cueMs}
        display={cueMs === 0 ? 'Off' : `${cueMs} ms early`}
        range={{ min: 0, max: 250, step: 5 }}
        scale={['Off (on the click)', '250 ms early']}
        onChange={setKaraokeCueMs}
      />
      <p className="settings-hint">
        How long before its click the next word&rsquo;s outline takes its beat color (default {KARAOKE_CUE_DEFAULT_MS}{' '}
        ms). Off: a word only lights as it&rsquo;s sung. Applies at once, even while playing.
      </p>
      <pre className="debug-overlay__karaoke">
        {info ? describeKaraokeLayout(info).join('\n') : 'Show the Karaoke animation to see its layout.'}
      </pre>
    </>
  );
}
