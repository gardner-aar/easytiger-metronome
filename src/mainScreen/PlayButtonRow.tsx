import { PlayIcon, StopIcon } from '../components/icons';
import './PlayButtonRow.css';

interface PlayButtonRowProps {
  bpm: number;
  onOpenKeypad: () => void;
  isPlaying: boolean;
  onPlayStop: () => void;
  isHidden?: boolean;
}

export function PlayButtonRow({ bpm, onOpenKeypad, isPlaying, onPlayStop, isHidden = false }: PlayButtonRowProps) {
  return (
    <div className={isHidden ? 'play-row play-row--hidden' : 'play-row'} aria-hidden={isHidden}>
      <button type="button" className="play-row__bpm-display" onClick={onOpenKeypad} aria-label="Enter BPM">
        <span className="play-row__bpm-value">{bpm}</span>
        <span className="play-row__bpm-unit">BPM</span>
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
