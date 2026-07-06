// TEMPORARY — dev-only concept route (round 3, "signal-press").
// Visible 12-column grid rules — the Swiss half of the fusion. Absolutely
// positioned hairlines inside a .frame section; purely decorative.

import * as React from 'react';
import styles from './grid-lines.module.css';

export function GridLines({ dark }: { dark?: boolean }) {
  return (
    <div className={styles.gridLines} data-dark={dark || undefined} aria-hidden='true'>
      {Array.from({ length: 13 }, (_, i) => (
        <span key={i} style={{ left: `${(i / 12) * 100}%` }} />
      ))}
    </div>
  );
}
