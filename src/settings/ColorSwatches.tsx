import type { CSSProperties } from 'react';
import { ALL_PALETTES, HUES, colorLabel, paletteKey, type ColorName, type Vividness } from './explorerPalettes';

interface ColorSwatchesProps {
  title: string;
  selected: ColorName;
  onPick: (color: ColorName) => void;
  // Each swatch shows its hue at the current Soft/Rich (Advanced > Appearance).
  vividness: Vividness;
}

// One area's row of 5 Color swatches (Settings > Appearance).
export function ColorSwatches({ title, selected, onPick, vividness }: ColorSwatchesProps) {
  return (
    <div className="settings-swatches">
      <h3 className="settings-swatches__title">
        {title}: <span className="settings-swatches__name">{colorLabel(selected)}</span>
      </h3>
      <div className="settings-swatches__grid" data-kbd-grid>
        {HUES.map(({ name, label }) => (
          <button
            key={name}
            type="button"
            className={selected === name ? 'settings-swatch settings-swatch--selected' : 'settings-swatch'}
            style={{ '--swatch': ALL_PALETTES[paletteKey(name, vividness)].highlight } as CSSProperties}
            title={label}
            aria-label={`${title}: ${label}`}
            aria-pressed={selected === name}
            onClick={() => onPick(name)}
          />
        ))}
      </div>
    </div>
  );
}
