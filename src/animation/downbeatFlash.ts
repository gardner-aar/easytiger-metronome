// Settings > Animation > Flash Downbeat (2026-09-26): a brief cue on each
// beat 1. The picker is for trying styles on a device; the winner becomes a
// plain on/off switch. Invert, Glow Ring, Inner Glow and Drawing were tried
// and removed 2026-09-29 (a saved one falls back to the default via
// isDownbeatFlash); Header Line was added the same day. Labels shortened to
// Top/Box/Fill 2026-09-29 to fit the Animation Row's button (the stored keys
// are unchanged).
export type DownbeatFlash = 'off' | 'border' | 'background' | 'line';

export const DOWNBEAT_FLASH_OPTIONS: readonly { key: DownbeatFlash; label: string }[] = [
  { key: 'off', label: 'Off' },
  { key: 'line', label: 'Top' },
  { key: 'border', label: 'Box' },
  { key: 'background', label: 'Fill' },
];

export const DOWNBEAT_FLASH_ORDER: readonly DownbeatFlash[] = DOWNBEAT_FLASH_OPTIONS.map((o) => o.key);

export const DEFAULT_DOWNBEAT_FLASH: DownbeatFlash = 'off';

export function isDownbeatFlash(v: unknown): v is DownbeatFlash {
  return DOWNBEAT_FLASH_OPTIONS.some((o) => o.key === v);
}

// The flash's color, the same for every style (2026-09-29, a toggle to try
// both on a device): 'glow' is the drawing's lit-beat glow (--anim-on),
// 'count' the Beat Counter's "1" (--anim-count-downbeat). Both from the
// animation area's Color, including the Header Line's bar (MainScreen.css).
export type DownbeatFlashColor = 'glow' | 'count';

export const DEFAULT_DOWNBEAT_FLASH_COLOR: DownbeatFlashColor = 'glow';

export function isDownbeatFlashColor(v: unknown): v is DownbeatFlashColor {
  return v === 'glow' || v === 'count';
}
