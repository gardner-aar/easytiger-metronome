import { Fragment } from 'react';

// A pill button's summary (pillLabels.ts): the parts joined by a small dot.
// One line, ellipsized by its container. Parts from `italicFrom` on are
// italic (the details after the main part).
export function PillParts({
  parts,
  className,
  italicFrom,
}: {
  parts: readonly string[];
  className: string;
  italicFrom?: number;
}) {
  return (
    <span className={className}>
      {parts.map((part, i) => (
        <Fragment key={i}>
          {i > 0 && (
            <span className="pill-dot" aria-hidden="true">
              •
            </span>
          )}
          {italicFrom !== undefined && i >= italicFrom ? <span className="pill-italic">{part}</span> : part}
        </Fragment>
      ))}
    </span>
  );
}
