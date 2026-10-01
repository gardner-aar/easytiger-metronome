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

// The flash is always in the drawing's lit-beat glow (--anim-on). Flash in
// Count 1 Color (the Beat Counter's "1" instead) was a setting from
// 2026-09-29 to 2026-10-01; a saved downbeatFlashColor is ignored.
