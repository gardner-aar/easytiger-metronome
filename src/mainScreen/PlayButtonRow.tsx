import './PlayButtonRow.css';

interface PlayButtonRowProps {
  bpm: number;
  onOpenKeypad: () => void;
  onTap: () => void;
  isHidden?: boolean;
}

export function PlayButtonRow({ bpm, onOpenKeypad, onTap, isHidden = false }: PlayButtonRowProps) {
  return (
    <div className={isHidden ? 'play-row play-row--hidden' : 'play-row'} aria-hidden={isHidden}>
      <button type="button" className="play-row__bpm-display" onClick={onOpenKeypad} aria-label="Enter BPM">
        <span className="play-row__bpm-value">{bpm}</span>
        <span className="play-row__bpm-unit">BPM</span>
      </button>

      <button
        type="button"
        className="play-row__tap-btn"
        onPointerDown={(e) => {
          e.preventDefault();
          onTap();
        }}
      >
        Tap
      </button>
    </div>
  );
}
