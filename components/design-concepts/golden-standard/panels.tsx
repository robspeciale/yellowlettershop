/**
 * TEMPORARY — dev-only concept route ("golden-standard"), not shipping UI.
 * Tab-panel content: dense campaigns table (focusable rows, gold rule +
 * chevron on hover), orders list with draw-on gold progress bars, and the
 * USPS tracking timeline with a gold fill line that draws on view.
 */

import * as React from 'react';

import {
  CAMPAIGNS,
  ORDERS,
  TRACKED_ORDER,
  type CampaignStatus,
  type TrackingStep,
} from './sample-data';
import tokens from './gs-tokens.module.css';
import product from './gs-product.module.css';
import styles from './gs-panels.module.css';
import timeline from './gs-timeline.module.css';

const PILL_CLASS: Record<CampaignStatus, string> = {
  production: styles.pillProduction,
  proof: styles.pillProof,
  mailed: styles.pillMailed,
  delivered: styles.pillDelivered,
  draft: styles.pillDraft,
};

export function CampaignTable() {
  return (
    <div className={`${product.glassCard} ${product.panel}`}>
      <div className={product.panelHead}>
        <h3 className={product.panelTitle}>Campaigns</h3>
        <a className={tokens.goldLink} href="#campaigns">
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
              <tr key={campaign.name} className={styles.row} tabIndex={0}>
                <td>
                  <span className={styles.cellName}>{campaign.name}</span>
                  <span className={styles.rowChevron} aria-hidden>
                    →
                  </span>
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
    </div>
  );
}

export function OrdersPanel() {
  return (
    <div className={`${product.glassCard} ${product.panel}`}>
      <div className={product.panelHead}>
        <h3 className={product.panelTitle}>Orders</h3>
        <a className={tokens.goldLink} href="#orders">
          Order history
        </a>
      </div>
      <div className={styles.orderList}>
        {ORDERS.map((order) => (
          <a
            key={order.id}
            className={styles.orderRow}
            href={`#${order.id.toLowerCase()}`}
            style={
              { '--gs-progress': `${order.progress}%` } as React.CSSProperties
            }
          >
            <span>
              <span className={styles.orderId}>{order.id}</span>
              <span className={styles.orderName}>{order.campaign}</span>
            </span>
            <span>
              <span className={PILL_CLASS[order.status]}>
                <span className={styles.pillDot} aria-hidden />
                {order.statusLabel}
              </span>
            </span>
            <span>
              <span className={styles.orderAmount}>{order.amount}</span>
              <span className={styles.orderEta}>{order.eta}</span>
            </span>
            <span className={styles.orderProgress} aria-hidden>
              <span className={styles.orderProgressFill} />
            </span>
          </a>
        ))}
      </div>
    </div>
  );
}

const STEP_CLASS: Record<TrackingStep['state'], string> = {
  done: timeline.stepDone,
  current: timeline.stepCurrent,
  pending: timeline.stepPending,
};

export function TrackingPanel() {
  return (
    <div className={`${product.glassCard} ${product.panel}`}>
      <div className={product.panelHead}>
        <h3 className={product.panelTitle}>Tracking</h3>
        <a className={tokens.goldLink} href="#tracking">
          All orders
        </a>
      </div>

      <div className={timeline.orderMeta}>
        <div>
          <span className={styles.orderId}>{TRACKED_ORDER.id}</span>
          <span className={styles.orderName}>{TRACKED_ORDER.name}</span>
        </div>
        <span className={timeline.orderQty}>{TRACKED_ORDER.qty}</span>
      </div>

      <div className={timeline.timeline}>
        <span className={timeline.timelineRail} aria-hidden />
        <span className={timeline.timelineFill} aria-hidden />
        <ol className={timeline.timelineList}>
          {TRACKED_ORDER.steps.map((step) => (
            <li
              key={step.label}
              className={`${timeline.step} ${STEP_CLASS[step.state]}`}
            >
              <span className={timeline.stepDot} aria-hidden />
              <div className={timeline.stepLabel}>
                <span>{step.label}</span>
                <span className={timeline.stepDate}>{step.date}</span>
              </div>
              {step.note ? (
                <p className={timeline.stepNote}>{step.note}</p>
              ) : null}
            </li>
          ))}
        </ol>
      </div>
    </div>
  );
}
