import { Fragment } from 'react';

// A pill button's summary (pillLabels.ts): the parts joined by a small dot,
// or by " | " (the Sound pill's Count | Sub). One line, ellipsized by its
// container -- except the Sound pill in phone landscape, whose CSS stacks
// the parts (.pill-part) and hides the bar.
export function PillParts({
  parts,
  className,
  separator = 'dot',
}: {
  parts: readonly string[];
  className: string;
  separator?: 'dot' | 'bar';
}) {
  return (
    <span className={className}>
      {parts.map((part, i) => (
        <Fragment key={i}>
          {i > 0 &&
            (separator === 'dot' ? (
              <span className="pill-dot" aria-hidden="true">
                •
              </span>
            ) : (
              <span className="pill-bar" aria-hidden="true">
                {' | '}
              </span>
            ))}
          {separator === 'dot' ? part : <span className="pill-part">{part}</span>}
        </Fragment>
      ))}
    </span>
  );
}
