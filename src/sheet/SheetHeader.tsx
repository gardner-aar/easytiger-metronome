import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';

interface SheetHeaderProps {
  // Sheet.tsx's header slot DOM node (its children-as-a-function form).
  // Portaled into rather than rendered in-flow so the header sits outside
  // the sheet's scrollable area entirely, immune to both normal scroll and
  // iOS Safari's rubber-band overscroll bounce -- see Sheet.tsx.
  headerSlot: HTMLDivElement | null;
  title: ReactNode;
  // Omit a side to leave its grid cell empty (the fixed-width columns keep
  // the title centered either way) rather than rendering a dead button.
  left?: ReactNode;
  right?: ReactNode;
  // Settings > Advanced and its pages: an accent-filled header, so they can't
  // be mistaken for the regular Settings pages at a glance...
  advanced?: boolean;
  // ...with this small label over the title (omitted on the Advanced page
  // itself, where it would just repeat the title).
  eyebrow?: string;
}

// The Back/X -- Title -- Done/check bar shared by Settings pages
// (SettingsPageShell) and the BPM Keypad, so every
// sheet's header looks the same by construction. Buttons in the side slots
// use the .sheet-header__btn / .sheet-header__icon classes.
export function SheetHeader({ headerSlot, title, left, right, advanced = false, eyebrow }: SheetHeaderProps) {
  if (!headerSlot) return null;
  return createPortal(
    <div className={advanced ? 'sheet-header sheet-header--advanced' : 'sheet-header'}>
      {left ?? <span />}
      <span className="sheet-header__title">
        {eyebrow && <span className="sheet-header__eyebrow">{eyebrow}</span>}
        {title}
      </span>
      {right ?? <span />}
    </div>,
    headerSlot,
  );
}
