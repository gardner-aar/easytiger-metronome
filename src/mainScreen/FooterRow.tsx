import { GearIcon } from '../components/icons';
import './FooterRow.css';

interface FooterRowProps {
  onOpenSettings: () => void;
}

export function FooterRow({ onOpenSettings }: FooterRowProps) {
  return (
    <div className="footer-row">
      <button type="button" className="footer-row__settings-btn" onClick={onOpenSettings} aria-label="App settings">
        <GearIcon className="footer-row__icon" />
      </button>
    </div>
  );
}
