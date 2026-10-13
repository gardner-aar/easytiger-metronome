import { useEffect, useState } from 'react';

// The desktop panel beside the app's card (DesktopPanel.tsx), in the left
// gutter. Wide enough for the 480px card plus a ~280px column either side;
// DesktopPanel.css repeats this query.
export const DESKTOP_PANEL_QUERY =
  '(hover: hover) and (pointer: fine) and (min-width: 1040px) and (min-height: 600px)';

export function useMediaQuery(query: string): boolean {
  const [matches, setMatches] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const mql = window.matchMedia(query);
    const onChange = () => setMatches(mql.matches);
    mql.addEventListener('change', onChange);
    return () => mql.removeEventListener('change', onChange);
  }, [query]);
  return matches;
}
