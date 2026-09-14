import { GearIcon, SpeakerIcon, SpeakerMutedIcon } from '../components/icons';
import './FooterRow.css';

interface FooterRowProps {
  volume: number;
  onVolumeChange: (volume: number) => void;
  onOpenSettings: () => void;
}

// Volume moved here from App Settings, to the left of the Gear icon, per
// docs/wireframe - main screen.png -- grey (--neutral, index.css) rather
// than either accent color, so it reads as neither "BPM Dial stuff" nor
// "Click/Drums stuff".
export function FooterRow({ volume, onVolumeChange, onOpenSettings }: FooterRowProps) {
  return (
    <div className="footer-row">
      <div className="footer-row__volume">
        {volume === 0 ? (
          <SpeakerMutedIcon className="footer-row__speaker-icon" />
        ) : (
          <SpeakerIcon className="footer-row__speaker-icon" />
        )}
        <input
          type="range"
          min={0}
          max={1}
          step={0.01}
          value={volume}
          onChange={(e) => onVolumeChange(Number(e.target.value))}
          className="footer-row__volume-slider"
          aria-label="App volume"
        />
      </div>
      <button type="button" className="footer-row__settings-btn" onClick={onOpenSettings} aria-label="App settings">
        <GearIcon className="footer-row__icon" />
      </button>
    </div>
  );
}
