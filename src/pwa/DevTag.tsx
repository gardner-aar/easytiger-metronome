import { isDevSite } from './installContext';

// The amber DEV pill (index.css .dev-tag), only off production (isDevSite):
// beside the desktop panel's address and on its QR tile, on the Settings
// gear's corner and beside the Settings title.
export function DevTag({ className }: { className?: string }) {
  if (!isDevSite()) return null;
  return <span className={className ? `dev-tag ${className}` : 'dev-tag'}>DEV</span>;
}
