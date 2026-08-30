import { useState } from 'react';
import type { ReactNode } from 'react';
import { BackArrowIcon, ChevronRightIcon, CheckIcon, SpeakerIcon, SpeakerMutedIcon } from '../components/icons';
import type { Theme } from './theme';
import './SettingsSheet.css';

const TAP_TEMPO_ALPHA_MIN = 0.1;
const TAP_TEMPO_ALPHA_MAX = 0.9;
const TAP_TEMPO_ALPHA_STEP = 0.05;

const THEME_OPTIONS: readonly { key: Theme; label: string }[] = [
  { key: 'light', label: 'Light' },
  { key: 'dark', label: 'Dark' },
  { key: 'system', label: 'System' },
];

type SettingsPage = 'root' | 'theme' | 'advanced';

interface SettingsSheetProps {
  volume: number;
  onVolumeChange: (volume: number) => void;
  theme: Theme;
  onThemeChange: (theme: Theme) => void;
  tapTempoAlpha: number;
  onTapTempoAlphaChange: (alpha: number) => void;
}

function themeLabel(theme: Theme): string {
  return THEME_OPTIONS.find((o) => o.key === theme)?.label ?? 'System';
}

export function SettingsSheet({
  volume,
  onVolumeChange,
  theme,
  onThemeChange,
  tapTempoAlpha,
  onTapTempoAlphaChange,
}: SettingsSheetProps) {
  const [page, setPage] = useState<SettingsPage>('root');

  if (page === 'theme') {
    return (
      <SettingsPageShell title="Theme" onBack={() => setPage('root')}>
        <ul className="settings-list">
          {THEME_OPTIONS.map(({ key, label }) => (
            <li key={key}>
              <button type="button" className="settings-row" onClick={() => onThemeChange(key)}>
                <span>{label}</span>
                {theme === key && <CheckIcon className="settings-row__check" />}
              </button>
            </li>
          ))}
        </ul>
      </SettingsPageShell>
    );
  }

  if (page === 'advanced') {
    return (
      <SettingsPageShell title="Advanced" onBack={() => setPage('root')}>
        <div className="settings-slider-row">
          <div className="settings-slider-row__header">
            <span>Tap Tempo Alpha</span>
            <span className="settings-slider-row__value">{tapTempoAlpha.toFixed(2)}</span>
          </div>
          <input
            type="range"
            min={TAP_TEMPO_ALPHA_MIN}
            max={TAP_TEMPO_ALPHA_MAX}
            step={TAP_TEMPO_ALPHA_STEP}
            value={tapTempoAlpha}
            onChange={(e) => onTapTempoAlphaChange(Number(e.target.value))}
            className="settings-slider"
          />
        </div>
      </SettingsPageShell>
    );
  }

  return (
    <div className="settings-page">
      <ul className="settings-list">
        <li className="settings-row settings-row--volume">
          {volume === 0 ? (
            <SpeakerMutedIcon className="settings-row__speaker-icon" />
          ) : (
            <SpeakerIcon className="settings-row__speaker-icon" />
          )}
          <input
            type="range"
            min={0}
            max={1}
            step={0.01}
            value={volume}
            onChange={(e) => onVolumeChange(Number(e.target.value))}
            className="settings-slider"
            aria-label="App volume"
          />
        </li>
        <li>
          <button type="button" className="settings-row" onClick={() => setPage('theme')}>
            <span>Theme</span>
            <span className="settings-row__trailing">
              <span className="settings-row__value">{themeLabel(theme)}</span>
              <ChevronRightIcon className="settings-row__chevron" />
            </span>
          </button>
        </li>
        <li>
          <button type="button" className="settings-row" onClick={() => setPage('advanced')}>
            <span>Advanced</span>
            <ChevronRightIcon className="settings-row__chevron" />
          </button>
        </li>
      </ul>
      <p className="settings-version">Build {__BUILD_SHA__}</p>
    </div>
  );
}

interface SettingsPageShellProps {
  title: string;
  onBack: () => void;
  children: ReactNode;
}

function SettingsPageShell({ title, onBack, children }: SettingsPageShellProps) {
  return (
    <div className="settings-page">
      <div className="settings-page__header">
        <button type="button" className="settings-page__back" onClick={onBack} aria-label="Back">
          <BackArrowIcon className="settings-page__back-icon" />
        </button>
        <span className="settings-page__title">{title}</span>
      </div>
      {children}
    </div>
  );
}
