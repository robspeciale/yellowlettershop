import * as React from 'react';
import { ORDER_TABLE } from './sample-data';
import styles from './table.module.css';

/**
 * TEMPORARY — dev-only concept route (round 2, "swiss-precision").
 * Dense data table sample: hairline row rules, heavy ink header rule,
 * tabular numerals, status squares. The working end of the system.
 */

function statusTone(status: string): string {
  if (status === 'In production' || status === 'Proof ready') {
    return styles.stActive ?? '';
  }
  if (status === 'Draft') return styles.stNext ?? '';
  return styles.stDone ?? '';
}

export function DenseTable() {
  return (
    <div className={styles.wrap}>
      <table className={styles.table}>
        <thead>
          <tr>
            <th scope='col'>Order</th>
            <th scope='col'>Campaign</th>
            <th scope='col'>Template</th>
            <th scope='col' className={styles.num}>
              Pieces
            </th>
            <th scope='col'>Mail date</th>
            <th scope='col'>Status</th>
            <th scope='col' className={styles.num}>
              Total
            </th>
          </tr>
        </thead>
        <tbody>
          {ORDER_TABLE.map((row) => (
            <tr key={row.order}>
              <td className={styles.order}>{row.order}</td>
              <td className={styles.campaign}>{row.campaign}</td>
              <td className={styles.muted}>{row.template}</td>
              <td className={styles.num}>{row.pieces}</td>
              <td className={styles.muted}>{row.mailDate}</td>
              <td>
                <span className={styles.status}>
                  <span className={statusTone(row.status)} aria-hidden='true' />
                  {row.status}
                </span>
              </td>
              <td className={styles.num}>{row.total}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
