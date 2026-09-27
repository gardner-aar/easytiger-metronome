// Settings > Animation > Flash Downbeat (2026-09-26): a brief cue on the
// animation frame on each beat 1. Several styles are on trial (the picker is
// for trying them on a device; the winner becomes a plain on/off switch).
export type DownbeatFlash = 'off' | 'border' | 'background' | 'invert' | 'glow';

export const DOWNBEAT_FLASH_OPTIONS: readonly { key: DownbeatFlash; label: string }[] = [
  { key: 'off', label: 'Off' },
  { key: 'border', label: 'Border' },
  { key: 'background', label: 'Background' },
  { key: 'invert', label: 'Invert' },
  { key: 'glow', label: 'Glow Ring' },
];

export const DEFAULT_DOWNBEAT_FLASH: DownbeatFlash = 'off';

export function isDownbeatFlash(v: unknown): v is DownbeatFlash {
  return DOWNBEAT_FLASH_OPTIONS.some((o) => o.key === v);
}
