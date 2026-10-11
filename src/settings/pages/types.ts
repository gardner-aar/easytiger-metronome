// Settings' pages (SettingsSheet.tsx routes between them).
export type SettingsPage =
  | 'root'
  | 'theme'
  | 'color'
  | 'keyboard'
  | 'install'
  | 'advanced'
  // Settings > Advanced's drill-down groups, then the pages under them.
  | 'advDial'
  | 'advTap'
  | 'advAnimations'
  | 'advAudio'
  | 'advDebug'
  | 'advBackup'
  | 'infoLogs'
  | 'restoreDefaults';

// What every page below the top one gets for its header (SettingsPageShell).
export interface PageProps {
  // Sheet.tsx's header slot, which SettingsPageShell portals the header into.
  headerSlot: HTMLDivElement | null;
  // Absent on a page Settings was opened straight onto (no Back there).
  onBack?: () => void;
  // Closes the whole sheet.
  onDone: () => void;
}

// How long a confirmation ("Restored to defaults", "Copied to clipboard")
// stays up.
export const STATUS_DURATION_MS = 2000;
