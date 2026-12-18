import { LookToggle } from '../../settings/settingsParts';
import {
  describeKaraokeLayout,
  setKaraokeGridDebug,
  useKaraokeGridDebug,
  useKaraokeLayoutInfo,
} from '../karaokeDebug';

// The Karaoke page (2026-12-17): the Karaoke Grid switch, which draws the
// animation's invisible layout grid over it (stays on with this overlay
// closed), and the layout's numbers, live.
export function KaraokePage() {
  const on = useKaraokeGridDebug();
  const info = useKaraokeLayoutInfo();
  return (
    <>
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
