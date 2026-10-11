// The EasyTiger logo (first pass, 2026-10-11): traced from the user's
// prototype PNG with potrace and squared into a 100-unit viewBox. One path in
// currentColor, so it takes the surrounding text color -- the face itself is
// the background showing through the stripes, which is what lets it work in
// every Color and in Dark mode. A hand-cleaned version should replace this.
// The app icons are rendered from the same path (`npm run icons`).

import { TIGER_PATH } from './tigerPath';

interface TigerLogoProps {
  className?: string;
  // Omit for a decorative logo (hidden from screen readers).
  title?: string;
}

export function TigerLogo({ className, title }: TigerLogoProps) {
  return (
    <svg
      viewBox="0 0 100 100"
      className={className}
      role={title ? 'img' : undefined}
      aria-label={title}
      aria-hidden={title ? undefined : true}
    >
      <path d={TIGER_PATH} fill="currentColor" />
    </svg>
  );
}
