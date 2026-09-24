import { GearIcon, SpeakerIcon, SpeakerMutedIcon } from '../components/icons';
import { VolumeSlider } from '../components/VolumeSlider';
import { useShortcutTitle } from '../keyboard/shortcutHints';
import './FooterRow.css';

interface FooterRowProps {
  volume: number;
  onVolumeChange: (volume: number) => void;
  onOpenSettings: () => void;
  debugOverlay?: boolean;
}

// Volume+Slider and Gear icon grouped together and centered as a unit
// (see FooterRow.css), Volume first then Gear.
export function FooterRow({ volume, onVolumeChange, onOpenSettings, debugOverlay = false }: FooterRowProps) {
  const settingsTitle = useShortcutTitle('Settings', 'settings');
  const volumeTitle = useShortcutTitle('Volume', 'volumeDown', 'volumeUp');
  return (
    <div className="footer-row">
      <div className="footer-row__volume">
        {volume === 0 ? (
          <SpeakerMutedIcon className="footer-row__speaker-icon" />
        ) : (
          <SpeakerIcon className="footer-row__speaker-icon" />
        )}
        <VolumeSlider volume={volume} onChange={onVolumeChange} debugOverlay={debugOverlay} title={volumeTitle} />
      </div>
      <button
        type="button"
        className={debugOverlay ? 'footer-row__settings-btn debug-hit-target' : 'footer-row__settings-btn'}
        onClick={onOpenSettings}
        title={settingsTitle}
        aria-label="App settings"
      >
        <GearIcon className="footer-row__icon" />
      </button>
    </div>
  );
}
