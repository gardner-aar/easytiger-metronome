import type { CSSProperties } from 'react';
import { LookToggle, SettingsPageShell } from '../settingsParts';
import { ALL_PALETTES, HUES, colorLabel, paletteKey, type ColorName, type Vividness } from '../explorerPalettes';
import type { PageProps } from './types';

// Settings > Color's two swatch rows, in on-screen order.
const COLOR_AREAS = [
  { key: 'anim', title: 'Animation Area' },
  { key: 'main', title: 'Main Area' },
] as const;

interface ColorPageProps extends PageProps {
  // A hue per area, and Soft or Rich for both.
  mainColor: ColorName;
  onMainColorChange: (color: ColorName) => void;
  animationColor: ColorName;
  onAnimationColorChange: (color: ColorName) => void;
  colorVividness: Vividness;
  onColorVividnessChange: (vividness: Vividness) => void;
}

export function ColorPage({
  headerSlot,
  onBack,
  onDone,
  mainColor,
  onMainColorChange,
  animationColor,
  onAnimationColorChange,
  colorVividness,
  onColorVividnessChange,
}: ColorPageProps) {
  const picks = { anim: [animationColor, onAnimationColorChange], main: [mainColor, onMainColorChange] } as const;
  return (
    <SettingsPageShell title="Color" onBack={onBack} onDone={onDone} headerSlot={headerSlot}>
      <LookToggle
        label="Rich Colors"
        on={colorVividness === 'rich'}
        onChange={(on) => onColorVividnessChange(on ? 'rich' : 'soft')}
      />
      <p className="settings-hint">On: deeper, more colorful. Off: Soft, paler and gentler. Applies to both areas.</p>
      {COLOR_AREAS.map(({ key, title }) => {
        const [selected, onPick] = picks[key];
        return (
          <div key={key} className="settings-swatches">
            <h3 className="settings-swatches__title">
              {title}: <span className="settings-swatches__name">{colorLabel(selected)}</span>
            </h3>
            <div className="settings-swatches__grid" data-kbd-grid>
              {HUES.map(({ name, label }) => (
                <button
                  key={name}
                  type="button"
                  className={selected === name ? 'settings-swatch settings-swatch--selected' : 'settings-swatch'}
                  style={{ '--swatch': ALL_PALETTES[paletteKey(name, colorVividness)].highlight } as CSSProperties}
                  title={label}
                  aria-label={`${title}: ${label}`}
                  aria-pressed={selected === name}
                  onClick={() => onPick(name)}
                />
              ))}
            </div>
          </div>
        );
      })}
    </SettingsPageShell>
  );
}
