import * as React from 'react';
import { ORDER_TABLE } from './sample-data';
import styles from './table.module.css';

/**
 * TEMPORARY — dev-only concept route (round 3, "kinetic-post").
 *
 * Dense orders table — where the system goes quiet. The one mechanical
 * tell: each row-number cell is a tiny flap that flips (rotateX) to a
 * yellow "open" face on row hover / focus. Rows are focusable with a
 * designed focus-visible state; everything else is still, tabular, exact.
 */

const STATUS_TONE: Record<string, string> = {
  Delivered: styles.tShip ?? '',
  Mailed: styles.tShip ?? '',
  'In production': styles.tWork ?? '',
  'Proof ready': styles.tWork ?? '',
  Draft: styles.tDraft ?? '',
};

export function DenseTable() {
  return (
    <div className={styles.tableScroll}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th className={styles.thNo} aria-label='row' />
            <th>Order</th>
            <th>Campaign</th>
            <th>Template</th>
            <th className={styles.num}>Pieces</th>
            <th>Mail date</th>
            <th>Status</th>
            <th className={styles.num}>Total</th>
          </tr>
        </thead>
        <tbody>
          {ORDER_TABLE.map((row, i) => (
            <tr key={row.order} tabIndex={0} className={styles.tr}>
              <td className={styles.noCell}>
                <span className={styles.noFlip} aria-hidden='true'>
                  <span className={styles.noFront}>
                    {String(i + 1).padStart(2, '0')}
                  </span>
                  <span className={styles.noBack}>→</span>
                </span>
              </td>
              <td className={styles.mono}>{row.order}</td>
              <td className={styles.tCampaign}>{row.campaign}</td>
              <td className={styles.tMuted}>{row.template}</td>
              <td className={`${styles.num} ${styles.mono}`}>{row.pieces}</td>
              <td className={styles.tMuted}>{row.mailDate}</td>
              <td>
                <span className={`${styles.chip} ${STATUS_TONE[row.status] ?? ''}`}>
                  <span className={styles.chipSq} aria-hidden='true' />
                  {row.status}
                </span>
              </td>
              <td className={`${styles.num} ${styles.mono}`}>{row.total}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
