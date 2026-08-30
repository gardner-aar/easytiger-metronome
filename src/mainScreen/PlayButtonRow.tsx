import { ChevronRightIcon, PlayIcon, StopIcon } from '../components/icons';
import './PlayButtonRow.css';

interface PlayButtonRowProps {
  isPlaying: boolean;
  onPlayStop: () => void;
  soundModeLabel: string;
  onOpenSoundConfig: () => void;
  isHidden?: boolean;
}

export function PlayButtonRow({
  isPlaying,
  onPlayStop,
  soundModeLabel,
  onOpenSoundConfig,
  isHidden = false,
}: PlayButtonRowProps) {
  return (
    <div className={isHidden ? 'play-row play-row--hidden' : 'play-row'} aria-hidden={isHidden}>
      <button type="button" className="play-row__mode-pill" onClick={onOpenSoundConfig}>
        <span className="play-row__mode-label">{soundModeLabel}</span>
        <ChevronRightIcon className="play-row__chevron" />
      </button>

      <button
        type="button"
        className="play-row__play-btn"
        onClick={onPlayStop}
        aria-label={isPlaying ? 'Stop' : 'Play'}
        aria-pressed={isPlaying}
      >
        {isPlaying ? <StopIcon /> : <PlayIcon />}
      </button>
    </div>
  );
}
