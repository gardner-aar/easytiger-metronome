import { LookToggle, NavRow, SettingsPageShell } from '../settingsParts';
import type { PageProps } from './types';

interface KeyboardPageProps extends PageProps {
  // docs/keyboard-shortcuts-spec.md.
  keyboardShortcuts: boolean;
  onKeyboardShortcutsChange: (on: boolean) => void;
  keyboardHints: boolean;
  onKeyboardHintsChange: (on: boolean) => void;
  onOpenShortcutHelp: () => void;
}

export function KeyboardPage({
  headerSlot,
  onBack,
  onDone,
  keyboardShortcuts,
  onKeyboardShortcutsChange,
  keyboardHints,
  onKeyboardHintsChange,
  onOpenShortcutHelp,
}: KeyboardPageProps) {
  return (
    <SettingsPageShell title="Keyboard Shortcuts" onBack={onBack} onDone={onDone} headerSlot={headerSlot}>
      <p className="settings-hint">
        For a computer or a tablet with a keyboard: Space plays and stops, the arrow keys change the tempo, and
        typing a number sets it. Press ? on the main screen to see them all.
      </p>
      <LookToggle label="Keyboard Shortcuts" on={keyboardShortcuts} onChange={onKeyboardShortcutsChange} />
      <LookToggle label="Show Hints" on={keyboardHints} onChange={onKeyboardHintsChange} />
      <p className="settings-hint">
        Hints are the key names shown when you hover over a button, and a reminder to press ?: beside the app
        on a wide screen, or a &ldquo;?&rdquo; button next to the logo otherwise. They only appear when a mouse,
        trackpad or keyboard has been used.
      </p>
      <ul className="settings-list">
        <NavRow label="View Shortcuts" onClick={onOpenShortcutHelp} />
      </ul>
    </SettingsPageShell>
  );
}
