// Settings > Animation > Flash Downbeat (2026-09-26): a brief cue on the
// animation frame on each beat 1. Several styles are on trial (the picker is
// for trying them on a device; the winner becomes a plain on/off switch).
// 'inner' and 'drawing' (2026-09-27) are for the no-box look (Settings >
// Advanced > Animations > Animation Box), where the others outline a box
// that isn't otherwise there.
export type DownbeatFlash = 'off' | 'border' | 'background' | 'invert' | 'glow' | 'inner' | 'drawing';

export const DOWNBEAT_FLASH_OPTIONS: readonly { key: DownbeatFlash; label: string }[] = [
  { key: 'off', label: 'Off' },
  { key: 'border', label: 'Border' },
  { key: 'background', label: 'Background' },
  { key: 'invert', label: 'Invert' },
  { key: 'glow', label: 'Glow Ring' },
  { key: 'inner', label: 'Inner Glow' },
  { key: 'drawing', label: 'Drawing' },
];

export const DEFAULT_DOWNBEAT_FLASH: DownbeatFlash = 'off';

export function isDownbeatFlash(v: unknown): v is DownbeatFlash {
  return DOWNBEAT_FLASH_OPTIONS.some((o) => o.key === v);
}
