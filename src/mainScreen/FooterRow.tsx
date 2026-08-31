import { ChevronRightIcon, GearIcon, SoundWaveIcon } from '../components/icons';
import './FooterRow.css';

interface FooterRowProps {
  soundModeLabel: string;
  onOpenSoundConfig: () => void;
  onOpenSettings: () => void;
}

export function FooterRow({ soundModeLabel, onOpenSoundConfig, onOpenSettings }: FooterRowProps) {
  return (
    <div className="footer-row">
      <button type="button" className="footer-row__mode-pill" onClick={onOpenSoundConfig}>
        <SoundWaveIcon className="footer-row__wave" />
        <span className="footer-row__mode-label">{soundModeLabel}</span>
        <ChevronRightIcon className="footer-row__chevron" />
      </button>

      <button type="button" className="footer-row__settings-btn" onClick={onOpenSettings} aria-label="App settings">
        <GearIcon className="footer-row__icon" />
      </button>
    </div>
  );
}
