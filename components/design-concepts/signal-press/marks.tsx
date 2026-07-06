// TEMPORARY — dev-only concept route (round 3, "signal-press").
// Waybill graphic language set with Swiss discipline: barcode, numbered
// section tags aligned to rules, status chips. Server-safe (no hooks).

import * as React from 'react';
import type { PressStatus } from './sample-data';
import { STATUS_LABEL } from './sample-data';
import styles from './marks.module.css';

const BARCODE_WIDTHS = [
  3, 1, 2, 1, 4, 1, 1, 2, 3, 1, 2, 4, 1, 1, 3, 2, 1, 1, 4, 2, 1, 3, 1, 2, 1,
  4, 1, 2, 2, 1, 3, 1,
] as const;

export function Barcode({ className }: { className?: string }) {
  return (
    <span className={`${styles.barcode} ${className ?? ''}`} aria-hidden='true'>
      {BARCODE_WIDTHS.map((w, i) => (
        <i key={i} style={{ width: `${w}px` }} />
      ))}
    </span>
  );
}

export function SectionTag({ index, label }: { index: string; label: string }) {
  return (
    <span className={styles.sectionTag}>
      <span className={styles.sectionIndex}>{index}</span>
      <span className={styles.sectionLabel}>{label}</span>
    </span>
  );
}

export function StatusChip({ status }: { status: PressStatus }) {
  return (
    <span className={styles.chip} data-status={status}>
      <i aria-hidden='true' />
      {STATUS_LABEL[status]}
    </span>
  );
}
