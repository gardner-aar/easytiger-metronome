import { useCallback, useEffect, useRef, useState } from 'react';

export interface TimedToast {
  // A new id per show, so the element remounts and its entrance replays.
  id: number;
  text: string;
}

// A short status message that clears itself after `ms`; showing another one
// restarts the timer. Where it's drawn is up to the caller.
export function useTimedToast(ms: number): [TimedToast | null, (text: string) => void] {
  const [toast, setToast] = useState<TimedToast | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const show = useCallback(
    (text: string) => {
      setToast((prev) => ({ id: (prev?.id ?? 0) + 1, text }));
      if (timerRef.current !== null) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => setToast(null), ms);
    },
    [ms],
  );

  useEffect(
    () => () => {
      if (timerRef.current !== null) clearTimeout(timerRef.current);
    },
    [],
  );

  return [toast, show];
}
