import type { CSSProperties } from 'react';
import { GearIcon, SpeakerIcon, SpeakerMutedIcon } from '../components/icons';
import './FooterRow.css';

interface FooterRowProps {
  volume: number;
  onVolumeChange: (volume: number) => void;
  onOpenSettings: () => void;
}

// Volume moved here from App Settings, to the left of the Gear icon, per
// docs/wireframe - main screen.png -- track/fill grey (--neutral,
// index.css) rather than either accent color, so it reads as neither "BPM
// Dial stuff" nor "Click/Drums stuff". The thumb, though, uses --accent2 --
// this row is still fundamentally a Sound control (like the Click/Drums
// row it shares that accent with), so a plain white/grey thumb read as
// low-contrast filler rather than "the thing you drag"; see
// FooterRow.css's own comment for how the fill/thumb split is done (native
// range styling can't color them differently via accent-color alone).
export function FooterRow({ volume, onVolumeChange, onOpenSettings }: FooterRowProps) {
  const volumePercent = Math.round(volume * 100);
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
          // A custom property, not a direct background gradient on the
          // input itself -- the input's own box is now much taller than
          // the thin visible track (see FooterRow.css's own comment on
          // ::-webkit-slider-runnable-track), so the fill has to be drawn
          // by that pseudo-element instead, which only inline styles on
          // the real element can't reach but a custom property can (it
          // still cascades/inherits down into pseudo-element style
          // resolution). Firefox instead fills via ::-moz-range-progress
          // in CSS and never reads this.
          style={{ '--volume-percent': `${volumePercent}%` } as CSSProperties}
        />
      </div>
      <button type="button" className="footer-row__settings-btn" onClick={onOpenSettings} aria-label="App settings">
        <GearIcon className="footer-row__icon" />
      </button>
    </div>
  );
}
