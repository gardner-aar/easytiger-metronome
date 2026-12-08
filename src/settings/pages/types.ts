// Settings' pages (SettingsSheet.tsx routes between them).
// (Theme, Color, Stay Awake and Keyboard Shortcuts are on the top page since
// 2026-10-17; Advanced's Audio Session, Debug, Info Logs and Backup & Restore
// moved to the Debug Overlay, src/debug/overlay/.)
// (Add to Home Screen's written-steps page was removed 2026-11-04; 'guides'
// lists the install guides instead, src/pwa/InstallGuide.tsx.)
export type SettingsPage = 'root' | 'guides' | 'guide' | 'update' | 'report' | 'advanced' | 'restoreDefaults';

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
