import { useEffect, useState } from 'react';

// A short confirmation ("Copied", "Restored to defaults") that goes back to
// `idle` on its own after `ms`.
export function useExpiringStatus<T>(idle: T, ms: number) {
  const [status, setStatus] = useState<T>(idle);
  useEffect(() => {
    if (status === idle) return;
    const timer = setTimeout(() => setStatus(idle), ms);
    return () => clearTimeout(timer);
  }, [status, idle, ms]);
  return [status, setStatus] as const;
}
