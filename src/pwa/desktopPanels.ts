import { useEffect, useState } from 'react';

// The desktop panels beside the app's card -- install on the left
// (DesktopInstallPanel.tsx), keyboard on the right (DesktopKeyboardPanel.tsx).
// Wide enough for the 480px card plus a ~280px column either side; the CSS
// files repeat this query.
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
