// The single source of truth for every Color (Settings > Color).
//
// Edit values HERE, then run `npm run palette`: scripts/generatePalette.ts
// turns this into src/palette.generated.css (plain custom properties, so it
// works on every iOS the app supports -- no light-dark(), no color-mix()).
// `npm run audit:palette` fails if the generated file is stale, and reports
// contrast for every pairing the CSS uses.
//
// Kept free of `document`/imports on purpose: the generator and audit scripts
// import it under a node-only tsconfig.
//
// Adding a Color = adding one entry here (and running `npm run palette`).
// HueTheme, the Settings > Color list, its swatch, and saved-state validation
// all derive from this object.

// Colors that flip between Light and Dark. Each is a CSS custom property of
// the same name in kebab-case (textPrimary -> --text-primary); see the
// generator for the exact mapping.
export interface ModeColors {
  bg: string;
  surface: string;
  textPrimary: string;
  textSecondary: string;
  accent: string;
  accentMuted: string;
  border: string;
}

export interface Palette {
  label: string;
  light: ModeColors;
  dark: ModeColors;
  // The Box-Dots/Orbit "VU-meter glow": deliberately the SAME in Light and
  // Dark within a Color (a real meter's face doesn't change with room
  // lighting), but different across Colors. --accent-pale / --accent-bright.
  glowPale: string;
  // Also the swatch shown for this Color in Settings > Color.
  glowBright: string;
}

// 'apricot' is the original, already-shipped palette: it's the bare :root in
// the generated CSS (what applies when data-hue isn't set), so an install
// with no saved hueTheme sees no change. It must stay first.
export const DEFAULT_HUE = 'apricot';

export const PALETTES = {
  apricot: {
    label: 'Apricot',
    light: {
      bg: '#ffffff',
      surface: '#fff5e9',
      textPrimary: '#2b2420',
      textSecondary: '#6b5a4a',
      accent: '#f4a361',
      accentMuted: '#fbe4cd',
      border: '#f6ddc4',
    },
    dark: {
      bg: '#1b1713',
      surface: '#241f19',
      textPrimary: '#ece3d3',
      textSecondary: '#8f8474',
      accent: '#c8934c',
      accentMuted: '#4a3a22',
      border: '#3a332a',
    },
    glowPale: '#fbe4cd',
    glowBright: '#ff8a3d',
  },
  forestGreen: {
    label: 'Forest Green',
    light: {
      bg: '#ffffff',
      surface: '#ebfdf3',
      textPrimary: '#1a2b22',
      textSecondary: '#496a58',
      accent: '#75e6aa',
      accentMuted: '#d5f6e4',
      border: '#ccf0dd',
    },
    dark: {
      bg: '#131916',
      surface: '#1c2420',
      textPrimary: '#dfece5',
      textSecondary: '#7a9a89',
      accent: '#64ba8c',
      accentMuted: '#1f4732',
      border: '#2c3f35',
    },
    glowPale: '#d0f1df',
    glowBright: '#2cba6e',
  },
  deepIndigo: {
    label: 'Deep Indigo',
    light: {
      bg: '#ffffff',
      surface: '#efebfd',
      textPrimary: '#1e1b2a',
      textSecondary: '#504a69',
      accent: '#8d78e3',
      accentMuted: '#dcd6f5',
      border: '#d4cdef',
    },
    dark: {
      bg: '#141319',
      surface: '#1e1c23',
      textPrimary: '#e2e0eb',
      textSecondary: '#817b99',
      accent: '#7766b7',
      accentMuted: '#282145',
      border: '#302d3e',
    },
    glowPale: '#ddd7f4',
    glowBright: '#856edd',
  },
  antiqueBrass: {
    label: 'Antique Brass',
    light: {
      bg: '#ffffff',
      surface: '#fcf8ec',
      textPrimary: '#29261b',
      textSecondary: '#67614b',
      accent: '#dec77d',
      accentMuted: '#f4edd7',
      border: '#ede6ce',
    },
    dark: {
      bg: '#181713',
      surface: '#23221d',
      textPrimary: '#ebe8e0',
      textSecondary: '#97917c',
      accent: '#b3a26a',
      accentMuted: '#443c22',
      border: '#3d3a2e',
    },
    glowPale: '#f1e9d0',
    glowBright: '#cea727',
  },
  burgundy: {
    label: 'Burgundy',
    light: {
      bg: '#ffffff',
      surface: '#fdebf0',
      textPrimary: '#2a1b1f',
      textSecondary: '#694a51',
      accent: '#e37893',
      accentMuted: '#f5d6de',
      border: '#efcdd5',
    },
    dark: {
      bg: '#191315',
      surface: '#231c1e',
      textPrimary: '#ebe0e3',
      textSecondary: '#997b82',
      accent: '#b7667b',
      accentMuted: '#45212a',
      border: '#3e2d31',
    },
    glowPale: '#f4d7de',
    glowBright: '#cf3058',
  },
  teal: {
    label: 'Teal',
    light: {
      bg: '#ffffff',
      surface: '#ebfcfd',
      textPrimary: '#1a292b',
      textSecondary: '#49676a',
      accent: '#75dde6',
      accentMuted: '#d5f4f6',
      border: '#ccedf0',
    },
    dark: {
      bg: '#131819',
      surface: '#1c2324',
      textPrimary: '#dfebec',
      textSecondary: '#7a979a',
      accent: '#64b3ba',
      accentMuted: '#1f4347',
      border: '#2c3d3f',
    },
    glowPale: '#d0eef1',
    glowBright: '#25a5b1',
  },
} satisfies Record<string, Palette>;

export type HueKey = keyof typeof PALETTES;
