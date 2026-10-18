import { useExpiringStatus } from '../../settings/useExpiringStatus';

const STATUS_MS = 2000;

export interface TipCounter {
  name: string;
  // What it says and when it shows.
  description: string;
  shown: number;
  // Retired once shown reaches this.
  max: number;
}

interface TipsPageProps {
  tips: readonly TipCounter[];
  // Every counter back to 0, nothing else changed.
  onReset: () => void;
}

// The one-time tips and how many times each has shown (Settings > Advanced >
// Debug's Restore Tip Counters until 2026-10-17).
export function TipsPage({ tips, onReset }: TipsPageProps) {
  const [reset, setReset] = useExpiringStatus(false, STATUS_MS);
  return (
    <>
      <ul className="debug-overlay__tips">
        {tips.map((tip) => (
          <li key={tip.name} className="debug-overlay__tip">
            <div className="debug-overlay__tip-head">
              <span className="debug-overlay__tip-name">{tip.name}</span>
              <span className="debug-overlay__tip-count" data-done={tip.shown >= tip.max || undefined}>
                {tip.shown} / {tip.max}
              </span>
            </div>
            <p className="settings-hint">{tip.description}</p>
          </li>
        ))}
      </ul>
      <div className="debug-overlay__actions">
        <button
          type="button"
          className="debug-overlay__btn debug-overlay__btn--primary"
          onClick={() => {
            onReset();
            setReset(true);
          }}
        >
          Reset Tip Counters
        </button>
        {reset && <span className="debug-overlay__status">Tips will show again</span>}
      </div>
    </>
  );
}
