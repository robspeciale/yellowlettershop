import * as React from 'react';
import styles from './grid-lines.module.css';

/**
 * TEMPORARY — dev-only concept route (round 2, "swiss-precision").
 *
 * The visible grid: hairline column rules drawn behind a section's content.
 * Rendered as an absolutely-positioned 12-column grid (4 on small screens)
 * whose cell borders line up exactly with content laid out on the same
 * `repeat(12, 1fr)` template inside the same `.frame` container.
 */
export function GridLines({ strong = false }: { strong?: boolean }) {
  return (
    <div
      aria-hidden='true'
      className={strong ? `${styles.lines} ${styles.strong}` : styles.lines}
    >
      {Array.from({ length: 12 }, (_, i) => (
        <span key={i} className={styles.cell} data-col={i + 1} />
      ))}
    </div>
  );
}
