'use client';

// TEMPORARY — dev-only concept route (round 3, "signal-press").
// Press-floor tables: campaign runs (filterable) and the dispatch log.
// Signature row interaction: hovering/focusing a row slides a yellow
// STAMP-EDGE in from the left (transform-only) while the run number inverts
// to a yellow chip. Rows are focusable so keyboard users get the same state.

import * as React from 'react';
import { StatusChip } from './marks';
import { CAMPAIGNS, DISPATCH_LOG } from './sample-data';
import type { PressStatus } from './sample-data';
import styles from './ops-tables.module.css';

export function CampaignTable({ filter }: { filter: 'all' | PressStatus }) {
  const rows =
    filter === 'all' ? CAMPAIGNS : CAMPAIGNS.filter((c) => c.status === filter);

  return (
    <div className={styles.scroll}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th className={styles.thRun}>Run</th>
            <th>Campaign</th>
            <th>Owner</th>
            <th>Product</th>
            <th className={styles.thRight}>Qty</th>
            <th>Status</th>
            <th className={styles.thProgress}>Progress</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.run} className={styles.row} tabIndex={0}>
              <td className={styles.tdRun}>
                <span className={styles.stampEdge} aria-hidden='true' />
                <span className={styles.runChip}>{row.run}</span>
              </td>
              <td className={styles.tdStrong}>{row.name}</td>
              <td>{row.owner}</td>
              <td>{row.product}</td>
              <td className={`${styles.tdMono} ${styles.tdRight}`}>{row.qty}</td>
              <td>
                <StatusChip status={row.status} />
              </td>
              <td className={styles.tdProgress}>
                <span className={styles.progress}>
                  <i style={{ transform: `scaleX(${row.progress / 100})` }} />
                </span>
                <span className={styles.progressPct}>{row.progress}%</span>
              </td>
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td className={styles.empty} colSpan={7}>
                No runs in this state — the floor is clear.
              </td>
            </tr>
          )}
        </tbody>
      </table>
    </div>
  );
}

export function DispatchList() {
  return (
    <div className={styles.scroll}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th className={styles.thRun}>Tracking</th>
            <th>Campaign</th>
            <th>Event</th>
            <th>Status</th>
            <th className={styles.thRight}>Scanned</th>
          </tr>
        </thead>
        <tbody>
          {DISPATCH_LOG.map((row) => (
            <tr key={row.tracking} className={styles.row} tabIndex={0}>
              <td className={styles.tdRun}>
                <span className={styles.stampEdge} aria-hidden='true' />
                <span className={styles.runChip}>{row.tracking}</span>
              </td>
              <td className={styles.tdStrong}>{row.campaign}</td>
              <td>{row.event}</td>
              <td>
                <StatusChip status={row.status} />
              </td>
              <td className={`${styles.tdMono} ${styles.tdRight}`}>{row.stamp}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
