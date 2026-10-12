// The app name, "EasyTiger Metronome", in the Offside font -- drawn from
// outlines (`npm run wordmark` renders wordmarkPath.ts), so no font file ships.
// One path in currentColor, like TigerLogo. Drawn for one size, in whole
// pixels (its width/height, and --wordmark-width for centering it), so keep it
// at that size: scaled, its edges land between pixels again.

import type { CSSProperties } from 'react';
import { WORDMARK_HEIGHT, WORDMARK_PATH, WORDMARK_VIEWBOX, WORDMARK_WIDTH } from './wordmarkPath';

interface WordmarkProps {
  className?: string;
}

export function Wordmark({ className }: WordmarkProps) {
  return (
    <svg
      viewBox={WORDMARK_VIEWBOX}
      width={WORDMARK_WIDTH}
      height={WORDMARK_HEIGHT}
      style={{ '--wordmark-width': `${WORDMARK_WIDTH}px` } as CSSProperties}
      className={className}
      role="img"
      aria-label="EasyTiger Metronome"
    >
      <path d={WORDMARK_PATH} fill="currentColor" />
    </svg>
  );
}
