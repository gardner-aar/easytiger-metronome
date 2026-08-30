import { ChevronRightIcon } from '../components/icons';
import './FooterRow.css';

interface FooterRowProps {
  soundModeLabel: string;
  onOpenSoundConfig: () => void;
}

export function FooterRow({ soundModeLabel, onOpenSoundConfig }: FooterRowProps) {
  return (
    <div className="footer-row">
      <button type="button" className="footer-row__mode-pill" onClick={onOpenSoundConfig}>
        <span className="footer-row__mode-label">{soundModeLabel}</span>
        <ChevronRightIcon className="footer-row__chevron" />
      </button>
    </div>
  );
}
