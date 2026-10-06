import type { PersistedAppState } from '../../persistence/appState';
import { BackupRestore } from '../BackupRestore';
import { SettingsPageShell } from '../settingsParts';
import type { PageProps } from './types';

// Everything persisted, for the export (configExport.ts).
export function BackupPage({ headerSlot, onBack, onDone, current }: PageProps & { current: PersistedAppState }) {
  return (
    <SettingsPageShell title="Backup & Restore" advanced onBack={onBack} onDone={onDone} headerSlot={headerSlot}>
      <BackupRestore current={current} />
    </SettingsPageShell>
  );
}
