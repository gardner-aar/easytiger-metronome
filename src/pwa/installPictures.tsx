import { useId, type ReactNode } from 'react';

// The install sheet's pictures (InstallSheet.tsx): drawn close-ups of
// Safari's own buttons, with a ring on the one to tap. Drawn, not
// screenshots: they follow the theme and Color, need no asset files, and
// only the shape of a button has to stay right across iOS releases (a
// screenshot goes stale with each one). Each is a close-up of the button,
// never a whole screen with an arrow: iOS 26 has three toolbar layouts, so
// "where on the screen" would often be wrong. Colors are classes in
// InstallSheet.css (theme tokens).

// The 24-unit glyphs from components/icons.tsx, as plain path data.
const SHARE_D =
  'M8.5 9H7a2 2 0 0 0-2 2v8a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-8a2 2 0 0 0-2-2h-1.5M12 3v11M8.5 6.5L12 3l3.5 3.5';
const ADD_D = 'M7 4h10a3 3 0 0 1 3 3v10a3 3 0 0 1-3 3H7a3 3 0 0 1-3-3V7a3 3 0 0 1 3-3zM12 8.5v7M8.5 12h7';
const BACK_D = 'M15 5l-7 7 7 7';
const FORWARD_D = 'M9 5l7 7-7 7';
const BOOK_D = 'M4 5.5C6.5 4.5 9.5 4.5 12 6c2.5-1.5 5.5-1.5 8-.5V19c-2.5-1-5.5-1-8 .5-2.5-1.5-5.5-1.5-8-.5zM12 6v13.5';
const TABS_D = 'M8 8V6a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2h-2M6 8h8a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2v-8a2 2 0 0 1 2-2z';

// A glyph centered on (cx, cy), drawn `size` units across.
function Glyph({ d, cx, cy, size }: { d: string; cx: number; cy: number; size: number }) {
  const s = size / 24;
  return (
    <path
      d={d}
      className="ip-glyph"
      transform={`translate(${cx - size / 2} ${cy - size / 2}) scale(${s})`}
      strokeWidth={1.8}
    />
  );
}

function Picture({ label, children }: { label: string; children: ReactNode }) {
  return (
    <svg className="install-picture" viewBox="0 0 160 100" role="img" aria-label={label}>
      {children}
    </svg>
  );
}

// The app's own icon, as Safari shows it in the Add dialog and the Home
// Screen shows it after.
function TigerIcon({ x, y, size }: { x: number; y: number; size: number }) {
  const clip = useId();
  return (
    <>
      <clipPath id={clip}>
        <rect x={x} y={y} width={size} height={size} rx={size * 0.22} />
      </clipPath>
      <image href="/apple-touch-icon.png" x={x} y={y} width={size} height={size} clipPath={`url(#${clip})`} />
    </>
  );
}

// iOS 26 on an iPhone (the Compact toolbar, the default): ⋯ at the end of
// the bar opens a menu with Share at the top.
export function MoreThenSharePicture() {
  return (
    <Picture label="Safari's bar with the ⋯ button, and its menu with Share at the top">
      <rect className="ip-card" x={40} y={4} width={116} height={48} rx={10} />
      <text className="ip-text ip-text--bold" x={52} y={21}>
        Share
      </text>
      <Glyph d={SHARE_D} cx={142} cy={17} size={14} />
      <line className="ip-line" x1={40} y1={29} x2={156} y2={29} />
      <text className="ip-text ip-text--muted" x={52} y={44}>
        Add to Bookmarks
      </text>
      <rect className="ip-ring" x={43} y={6} width={110} height={21} rx={7} />

      <rect className="ip-card" x={4} y={64} width={152} height={30} rx={15} />
      <Glyph d={BACK_D} cx={20} cy={79} size={14} />
      <rect className="ip-field" x={34} y={73} width={84} height={12} rx={6} />
      <g className="ip-dots">
        <circle cx={133} cy={79} r={1.9} />
        <circle cx={139} cy={79} r={1.9} />
        <circle cx={145} cy={79} r={1.9} />
      </g>
      <circle className="ip-ring" cx={139} cy={79} r={11} />
    </Picture>
  );
}

// iOS 16-18, and an iPad: Share is right in the toolbar.
export function ShareButtonPicture() {
  return (
    <Picture label="Safari's toolbar with the Share button">
      <rect className="ip-card" x={4} y={32} width={152} height={36} rx={10} />
      <Glyph d={BACK_D} cx={22} cy={50} size={16} />
      <Glyph d={FORWARD_D} cx={50} cy={50} size={16} />
      <Glyph d={SHARE_D} cx={80} cy={50} size={18} />
      <Glyph d={BOOK_D} cx={110} cy={50} size={16} />
      <Glyph d={TABS_D} cx={138} cy={50} size={16} />
      <circle className="ip-ring" cx={80} cy={49} r={14} />
    </Picture>
  );
}

// iOS 26's share sheet: a row of round buttons, View More under it, then
// Add to Home Screen in the list it opens.
export function ViewMorePicture() {
  return (
    <Picture label="The share sheet: View More under the round buttons, then Add to Home Screen">
      <rect className="ip-card" x={4} y={4} width={152} height={92} rx={12} />
      {[30, 63, 96, 129].map((cx) => (
        <circle key={cx} className="ip-field" cx={cx} cy={20} r={9} />
      ))}
      <rect className="ip-pill" x={50} y={36} width={60} height={16} rx={8} />
      <text className="ip-text ip-text--small" x={80} y={47.5} textAnchor="middle">
        View More
      </text>
      <rect className="ip-ring" x={47} y={33} width={66} height={22} rx={11} />

      <rect className="ip-pill" x={12} y={66} width={136} height={22} rx={7} />
      <text className="ip-text ip-text--list" x={18} y={80.5}>
        Add to Home Screen
      </text>
      <Glyph d={ADD_D} cx={138} cy={77} size={13} />
      <rect className="ip-ring" x={9} y={63} width={142} height={28} rx={9} />
    </Picture>
  );
}

// iOS 16-18's share sheet: one long list, Add to Home Screen part way down.
export function ScrollToAddPicture() {
  const rows = ['Copy', 'Add to Reading List', 'Add to Home Screen', 'Markup'];
  return (
    <Picture label="The share sheet's list, with Add to Home Screen part way down">
      <rect className="ip-card" x={4} y={4} width={152} height={92} rx={12} />
      {rows.map((row, i) => {
        const y = 8 + i * 21;
        const target = row === 'Add to Home Screen';
        return (
          <g key={row}>
            {i > 0 && <line className="ip-line" x1={12} y1={y} x2={148} y2={y} />}
            <text className={target ? 'ip-text' : 'ip-text ip-text--muted'} x={16} y={y + 14}>
              {row}
            </text>
            {target && <Glyph d={ADD_D} cx={138} cy={y + 10.5} size={14} />}
          </g>
        );
      })}
      <rect className="ip-ring" x={8} y={50} width={144} height={21} rx={7} />
    </Picture>
  );
}

// The Add to Home Screen dialog. iOS 26 adds the Open as Web App switch.
export function AddDialogPicture({ webAppSwitch }: { webAppSwitch: boolean }) {
  return (
    <Picture label="The Add to Home Screen dialog, with Add at the top right">
      <rect className="ip-card" x={4} y={4} width={152} height={92} rx={12} />
      <text className="ip-text ip-text--muted" x={14} y={22}>
        Cancel
      </text>
      <text className="ip-text ip-text--accent" x={146} y={22} textAnchor="end">
        Add
      </text>
      <rect className="ip-ring" x={120} y={9} width={32} height={19} rx={9.5} />
      <TigerIcon x={14} y={34} size={26} />
      <text className="ip-text" x={50} y={51}>
        EasyTiger
      </text>
      {webAppSwitch && (
        <>
          <line className="ip-line" x1={12} y1={68} x2={148} y2={68} />
          <text className="ip-text ip-text--small" x={14} y={86}>
            Open as Web App
          </text>
          <rect className="ip-switch" x={118} y={76} width={28} height={15} rx={7.5} />
          <circle className="ip-switch-knob" cx={138.5} cy={83.5} r={5.5} />
        </>
      )}
    </Picture>
  );
}

// The Home Screen afterwards: the tiger among the other icons.
export function HomeScreenPicture() {
  const others = [
    [14, 10],
    [50, 10],
    [86, 10],
    [122, 10],
    [14, 54],
    [50, 54],
    [122, 54],
  ];
  return (
    <Picture label="The EasyTiger tiger icon on the Home Screen">
      {others.map(([x, y]) => (
        <rect key={`${x},${y}`} className="ip-field" x={x} y={y} width={24} height={24} rx={6} />
      ))}
      <TigerIcon x={86} y={54} size={24} />
      <rect className="ip-ring" x={82} y={50} width={32} height={32} rx={9} />
      <text className="ip-text ip-text--tiny" x={98} y={94} textAnchor="middle">
        EasyTiger
      </text>
    </Picture>
  );
}
