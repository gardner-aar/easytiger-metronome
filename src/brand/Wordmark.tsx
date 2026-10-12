// The app name, "EasyTiger Metronome", in the Offside font -- drawn from
// outlines (`npm run wordmark` renders wordmarkPath.ts), so no font file ships.
// One path in currentColor, like TigerLogo.

import { WORDMARK_PATH, WORDMARK_VIEWBOX } from './wordmarkPath';

interface WordmarkProps {
  className?: string;
}

export function Wordmark({ className }: WordmarkProps) {
  return (
    <svg viewBox={WORDMARK_VIEWBOX} className={className} role="img" aria-label="EasyTiger Metronome">
      <path d={WORDMARK_PATH} fill="currentColor" />
    </svg>
  );
}
