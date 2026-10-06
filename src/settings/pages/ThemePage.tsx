import { CheckIcon } from '../../components/icons';
import { SettingsPageShell } from '../settingsParts';
import { THEME_OPTIONS, type Theme } from '../theme';
import type { PageProps } from './types';

interface ThemePageProps extends PageProps {
  theme: Theme;
  onThemeChange: (theme: Theme) => void;
}

export function ThemePage({ headerSlot, onBack, onDone, theme, onThemeChange }: ThemePageProps) {
  return (
    <SettingsPageShell title="Theme" onBack={onBack} onDone={onDone} headerSlot={headerSlot}>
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
