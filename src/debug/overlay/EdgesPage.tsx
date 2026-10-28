import { ChipRow, type Chip } from '../../mainScreen/ChipRow';
import type { BrowserEdges, EdgeShade, EdgeTop } from '../../pwa/browserEdges';

const TOP_CHIPS: readonly Chip<EdgeTop>[] = [
  { value: 'off', label: 'Off' },
  { value: 'band', label: 'Band' },
  { value: 'row', label: 'Top Row' },
];

const BOTTOM_CHIPS: readonly Chip<boolean>[] = [
  { value: false, label: 'Off' },
  { value: true, label: 'On' },
];

const SHADE_CHIPS: readonly Chip<EdgeShade>[] = [
  { value: 'slight', label: 'Slight (8%)' },
  { value: 'more', label: 'More (16%)' },
];

interface EdgesPageProps {
  edges: BrowserEdges;
  onChange: (edges: BrowserEdges) => void;
  // Only the website gets them (src/pwa/browserEdges.ts).
  active: boolean;
}

// TEMPORARY (2026-10-27): the website's darker-edges look test
// (src/pwa/browserEdges.ts), picked by eye on a phone.
export function EdgesPage({ edges, onChange, active }: EdgesPageProps) {
  return (
    <>
      <p className="settings-hint">
        {active
          ? "The website's edges, a little darker than the app, so Safari's bars don't look like part of it. Saved on this device."
          : 'Only the website in a phone or tablet browser gets these; here they do nothing.'}
      </p>
      <div className="settings-swatches">
        <h3 className="settings-swatches__title">Top (clock and battery)</h3>
        <ChipRow label="Top edge" chips={TOP_CHIPS} selected={edges.top} onSelect={(top) => onChange({ ...edges, top })} />
      </div>
      <div className="settings-swatches">
        <h3 className="settings-swatches__title">Bottom (address bar)</h3>
        <ChipRow
          label="Bottom edge"
          chips={BOTTOM_CHIPS}
          selected={edges.bottom}
          onSelect={(bottom) => onChange({ ...edges, bottom })}
        />
      </div>
      <div className="settings-swatches">
        <h3 className="settings-swatches__title">How much darker</h3>
        <ChipRow
          label="Shade"
          chips={SHADE_CHIPS}
          selected={edges.shade}
          onSelect={(shade) => onChange({ ...edges, shade })}
        />
      </div>
    </>
  );
}
