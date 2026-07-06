'use client';

// signal-yellow concept — shared "mail infrastructure" marks: section tags,
// barcodes, waybill corner ticks, and status chips. Dev-only.

import * as React from 'react';
import { STATUS_LABEL, type StatusKind } from './ops-data';
import styles from './marks.module.css';

export function SectionTag({ index, label }: { index: string; label: string }) {
  return (
    <span className={styles.tag}>
      <span className={styles.tagBox} aria-hidden />
      {index} / {label}
    </span>
  );
}

export function Barcode({ className }: { className?: string }) {
  return (
    <span
      className={className ? `${styles.barcode} ${className}` : styles.barcode}
      aria-hidden
    />
  );
}

export function CornerTicks() {
  return (
    <span className={styles.ticks} aria-hidden>
      <i />
      <i />
      <i />
      <i />
    </span>
  );
}

export function StatusChip({ status }: { status: StatusKind }) {
  return (
    <span className={styles.status} data-status={status}>
      <i aria-hidden />
      {STATUS_LABEL[status]}
    </span>
  );
}

export function StampChip({ label }: { label: string }) {
  return (
    <span className={styles.stampChip}>
      <span className={styles.stampChipInner}>{label}</span>
    </span>
  );
}
