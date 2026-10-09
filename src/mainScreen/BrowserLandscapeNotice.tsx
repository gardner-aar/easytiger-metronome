import { GearIcon, StopIcon } from '../components/icons';
import './BrowserLandscapeNotice.css';

interface BrowserLandscapeNoticeProps {
  isPlaying: boolean;
  onStop: () => void;
}

// A phone in landscape in a browser tab (2026-10-09): the browser's toolbar
// and tab bar take about a third of the height and can't be hidden, which
// left the dial tiny and the BPM wrapping. So the app steps aside there for
// "turn upright", and landscape is for the installed app. Shown purely by a
// media query (BrowserLandscapeNotice.css), so it follows rotation with no
// JS. Stop is here because a phone tipping over on the stand mid-lesson
// would otherwise keep clicking with no control in sight.
export function BrowserLandscapeNotice({ isPlaying, onStop }: BrowserLandscapeNoticeProps) {
  return (
    <div className="browser-landscape" role="status">
      <p className="browser-landscape__title">Turn your phone upright</p>
      <p className="browser-landscape__text">
        Landscape works in the installed app. To install it, tap{' '}
        <span className="browser-landscape__nowrap">
          <GearIcon className="browser-landscape__gear" /> Settings
        </span>{' '}
        in the app's top right corner, then <span className="browser-landscape__nowrap">Install App</span>.
      </p>
      {isPlaying && (
        <button type="button" className="browser-landscape__stop" onClick={onStop}>
          <StopIcon className="browser-landscape__stop-icon" />
          Stop
        </button>
      )}
    </div>
  );
}
