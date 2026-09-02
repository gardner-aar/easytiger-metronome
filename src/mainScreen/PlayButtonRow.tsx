import { ChevronRightIcon, SoundWaveIcon } from '../components/icons';
import './PlayButtonRow.css';

interface PlayButtonRowProps {
  bpm: number;
  onOpenKeypad: () => void;
  soundModeLabel: string;
  onOpenSoundConfig: () => void;
  isHidden?: boolean;
}

export function PlayButtonRow({
  bpm,
  onOpenKeypad,
  soundModeLabel,
  onOpenSoundConfig,
  isHidden = false,
}: PlayButtonRowProps) {
  return (
    <div className={isHidden ? 'play-row play-row--hidden' : 'play-row'} aria-hidden={isHidden}>
      <button type="button" className="play-row__bpm-display" onClick={onOpenKeypad} aria-label="Enter BPM">
        <span className="play-row__bpm-value">{bpm}</span>
        <span className="play-row__bpm-unit">BPM</span>
      </button>

      <button type="button" className="play-row__mode-pill" onClick={onOpenSoundConfig}>
        <SoundWaveIcon className="play-row__wave" />
        <span className="play-row__mode-label">{soundModeLabel}</span>
        <ChevronRightIcon className="play-row__chevron" />
      </button>
    </div>
  );
}
