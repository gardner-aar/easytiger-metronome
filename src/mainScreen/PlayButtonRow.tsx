import './PlayButtonRow.css';

interface PlayButtonRowProps {
  bpm: number;
  onOpenKeypad: () => void;
  isHidden?: boolean;
  debugOverlay?: boolean;
}

export function PlayButtonRow({ bpm, onOpenKeypad, isHidden = false, debugOverlay = false }: PlayButtonRowProps) {
  return (
    <div className={isHidden ? 'play-row play-row--hidden' : 'play-row'} aria-hidden={isHidden}>
      <button
        type="button"
        className={debugOverlay ? 'play-row__bpm-display debug-hit-target' : 'play-row__bpm-display'}
        onClick={onOpenKeypad}
        aria-label="Enter BPM"
      >
        <span className="play-row__bpm-value">{bpm}</span>
        {/* Positioned absolutely (see .play-row__bpm-unit) so it "hangs
            down" into the Dial's own whitespace below rather than adding a
            second line to this row's own layout height -- the row's flow
            height (and thus how far .play-row's negative margin needs to
            pull it up to meet the dial) is governed by the bold number
            alone, per docs/wireframe - main screen.png. */}
        <span className="play-row__bpm-unit">BPM</span>
      </button>
    </div>
  );
}
