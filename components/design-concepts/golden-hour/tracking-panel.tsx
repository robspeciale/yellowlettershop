/**
 * TEMPORARY — dev-only concept route ("golden-hour"), not shipping UI.
 * Per-order tracking timeline — the gold progress line is the brand
 * yellow doing literal work: light moving toward the mailbox.
 */

import * as React from 'react';

import { TRACKED_ORDER, type TrackingStep } from './sample-data';
import { SheenCard } from './sheen-card';
import styles from './gh-product.module.css';

const STEP_CLASS: Record<TrackingStep['state'], string> = {
  done: styles.stepDone,
  current: styles.stepCurrent,
  pending: styles.stepPending,
};

export function TrackingPanel() {
  return (
    <SheenCard className={styles.panel}>
      <div className={styles.panelHead}>
        <h3 className={styles.panelTitle}>Tracking</h3>
        <a className={styles.panelAction} href="#tracking">
          All orders
        </a>
      </div>

      <div className={styles.orderMeta}>
        <div>
          <span className={styles.orderId}>{TRACKED_ORDER.id}</span>
          <span className={styles.orderName}>{TRACKED_ORDER.name}</span>
        </div>
        <span className={styles.orderQty}>{TRACKED_ORDER.qty}</span>
      </div>

      <ol className={styles.timeline}>
        {TRACKED_ORDER.steps.map((step) => (
          <li
            key={step.label}
            className={`${styles.step} ${STEP_CLASS[step.state]}`}
          >
            <span className={styles.stepDot} aria-hidden />
            <div className={styles.stepLabel}>
              <span>{step.label}</span>
              <span className={styles.stepDate}>{step.date}</span>
            </div>
            {step.note ? <p className={styles.stepNote}>{step.note}</p> : null}
          </li>
        ))}
      </ol>
    </SheenCard>
  );
}
