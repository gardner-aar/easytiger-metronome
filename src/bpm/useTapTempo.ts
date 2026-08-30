import { useCallback, useEffect, useRef } from 'react';
import { TapTempoTracker } from './tapTempo';

export function useTapTempo(alpha: number, onBpm: (bpm: number) => void): () => void {
  const trackerRef = useRef<TapTempoTracker | null>(null);
  if (!trackerRef.current) {
    trackerRef.current = new TapTempoTracker({ alpha });
  }

  useEffect(() => {
    trackerRef.current?.setAlpha(alpha);
  }, [alpha]);

  return useCallback(() => {
    const bpm = trackerRef.current?.registerTap() ?? null;
    if (bpm !== null) onBpm(bpm);
  }, [onBpm]);
}
