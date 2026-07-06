import * as React from 'react';
import styles from './grid-lines.module.css';

/**
 * TEMPORARY — dev-only concept route (round 3, "kinetic-post").
 * The visible grid: hairline column rules drawn behind a section's content,
 * aligned with content laid out on the same repeat(12, 1fr) template inside
 * the same `.frame` container. Self-contained (no round-2 imports).
 */
export function GridLines({ strong = false }: { strong?: boolean }) {
  return (
    <div
      aria-hidden='true'
      className={strong ? `${styles.lines} ${styles.strong}` : styles.lines}
    >
      {Array.from({ length: 12 }, (_, i) => (
        <span key={i} className={styles.cell} />
      ))}
    </div>
  );
}
