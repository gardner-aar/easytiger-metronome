import { Fragment } from 'react';

// A pill button's summary (pillLabels.ts): the parts joined by a small dot.
// One line, ellipsized by its container. Each part is its own span, so a pill
// can choose which part gives way (the Sound pill's kit, BpmSoundRow.css).
export function PillParts({ parts, className }: { parts: readonly string[]; className: string }) {
  return (
    <span className={className}>
      {parts.map((part, i) => (
        <Fragment key={i}>
          {i > 0 && (
            <span className="pill-dot" aria-hidden="true">
              •
            </span>
          )}
          <span className="pill-part">{part}</span>
        </Fragment>
      ))}
    </span>
  );
}
