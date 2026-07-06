/**
 * TEMPORARY — dev-only concept route ("golden-hour"), not shipping UI.
 * Dense campaigns table — proves the system carries real operational
 * density (numbers, statuses, dates) without losing the daylight calm.
 */

import * as React from 'react';

import { CAMPAIGNS, type CampaignStatus } from './sample-data';
import { SheenCard } from './sheen-card';
import styles from './gh-product.module.css';

const PILL_CLASS: Record<CampaignStatus, string> = {
  production: styles.pillProduction,
  proof: styles.pillProof,
  mailed: styles.pillMailed,
  delivered: styles.pillDelivered,
  draft: styles.pillDraft,
};

export function CampaignTable() {
  return (
    <SheenCard className={styles.panel}>
      <div className={styles.panelHead}>
        <h3 className={styles.panelTitle}>Campaigns</h3>
        <a className={styles.panelAction} href="#campaigns">
          View all 12
        </a>
      </div>
      <div className={styles.tableWrap}>
        <table className={styles.table}>
          <thead>
            <tr>
              <th scope="col">Campaign</th>
              <th scope="col">Format</th>
              <th scope="col" style={{ textAlign: 'right' }}>
                Pieces
              </th>
              <th scope="col">Status</th>
              <th scope="col" style={{ textAlign: 'right' }}>
                Response
              </th>
              <th scope="col">In-home</th>
            </tr>
          </thead>
          <tbody>
            {CAMPAIGNS.map((campaign) => (
              <tr key={campaign.name}>
                <td>
                  <span className={styles.cellName}>{campaign.name}</span>
                  <span className={styles.cellSub}>{campaign.audience}</span>
                </td>
                <td>{campaign.format}</td>
                <td className={styles.cellNum}>
                  {campaign.pieces.toLocaleString('en-US')}
                </td>
                <td>
                  <span className={PILL_CLASS[campaign.status]}>
                    <span className={styles.pillDot} aria-hidden />
                    {campaign.statusLabel}
                  </span>
                </td>
                <td className={`${styles.cellNum} ${styles.cellStrong}`}>
                  {campaign.response}
                </td>
                <td>{campaign.inHome}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </SheenCard>
  );
}
