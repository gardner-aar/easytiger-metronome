// Settings > Animation > Flash Downbeat (2026-09-26): a brief cue on each
// beat 1. The picker is for trying styles on a device; the winner becomes a
// plain on/off switch. Invert, Glow Ring, Inner Glow and Drawing were tried
// and removed 2026-09-29 (a saved one falls back to the default via
// isDownbeatFlash); Header Line was added the same day.
export type DownbeatFlash = 'off' | 'border' | 'background' | 'line';

export const DOWNBEAT_FLASH_OPTIONS: readonly { key: DownbeatFlash; label: string }[] = [
  { key: 'off', label: 'Off' },
  { key: 'border', label: 'Border' },
  { key: 'background', label: 'Background' },
  { key: 'line', label: 'Header Line' },
];

export const DEFAULT_DOWNBEAT_FLASH: DownbeatFlash = 'off';

export function isDownbeatFlash(v: unknown): v is DownbeatFlash {
  return DOWNBEAT_FLASH_OPTIONS.some((o) => o.key === v);
}
