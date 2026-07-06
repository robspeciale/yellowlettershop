import * as React from 'react';
import { GridLines } from './grid-lines';
import {
  CAMPAIGNS,
  ORDER_ID,
  ORDER_STEPS,
  SCAN_WEEKS,
  STATS,
} from './sample-data';
import tokens from './tokens.module.css';
import styles from './strip.module.css';

/**
 * TEMPORARY — dev-only concept route (round 2, "swiss-precision").
 * The system applied to real product content: a stats band, then three
 * numbered panels — campaigns, an order timeline, delivery tracking.
 * Fully static (zero client JS): the discipline is the aesthetic.
 */

function StatusSquare({ tone }: { tone: 'done' | 'active' | 'next' }) {
  const cls =
    tone === 'active'
      ? styles.sqActive
      : tone === 'done'
        ? styles.sqDone
        : styles.sqNext;
  return <span className={cls} aria-hidden='true' />;
}

export function ProductStrip() {
  return (
    <section className={`${tokens.frame} ${styles.strip}`}>
      <GridLines />

      <div className={tokens.grid12}>
        {STATS.map((s) => (
          <div key={s.label} className={styles.stat}>
            <span className={styles.statValue}>
              {s.value}
              {s.unit ? <span className={styles.statUnit}>{s.unit}</span> : null}
            </span>
            <span className={styles.statLabel}>{s.label}</span>
          </div>
        ))}
      </div>

      <div className={styles.sectionHead}>
        <span className={tokens.kicker}>
          <span className={tokens.square} />
          The system on product content
        </span>
        <span className={styles.sectionHeadRight}>Campaigns · orders · tracking</span>
      </div>

      <div className={`${tokens.grid12} ${styles.panels}`}>
        <article className={styles.panel}>
          <header className={styles.panelHead}>
            <span className={styles.panelNo}>01</span>
            <h2 className={styles.panelTitle}>Campaigns</h2>
          </header>
          <ul className={styles.campaignList}>
            {CAMPAIGNS.map((c) => (
              <li key={c.name} className={styles.campaign}>
                <span className={styles.campaignName}>{c.name}</span>
                <span className={styles.campaignDetail}>{c.audience}</span>
                <span className={styles.campaignMeta}>
                  <span>{c.pieces} pieces</span>
                  <span className={styles.campaignStatus}>
                    <StatusSquare
                      tone={
                        c.status === 'In production'
                          ? 'active'
                          : c.status === 'Mailed'
                            ? 'done'
                            : 'next'
                      }
                    />
                    {c.status}
                  </span>
                </span>
                <span className={styles.progressTrack} aria-hidden='true'>
                  <span
                    className={styles.progressFill}
                    style={{ width: `${c.progress}%` }}
                  />
                </span>
              </li>
            ))}
          </ul>
        </article>

        <article className={styles.panel}>
          <header className={styles.panelHead}>
            <span className={styles.panelNo}>02</span>
            <h2 className={styles.panelTitle}>Order {ORDER_ID}</h2>
          </header>
          <ol className={styles.steps}>
            {ORDER_STEPS.map((step) => (
              <li key={step.label} className={styles.step} data-state={step.state}>
                <StatusSquare tone={step.state} />
                <span className={styles.stepLabel}>{step.label}</span>
                <span className={styles.stepDetail}>{step.detail}</span>
              </li>
            ))}
          </ol>
        </article>

        <article className={styles.panel}>
          <header className={styles.panelHead}>
            <span className={styles.panelNo}>03</span>
            <h2 className={styles.panelTitle}>Tracking</h2>
          </header>
          <div
            className={styles.chart}
            role='img'
            aria-label='Delivery scans by week, trailing eight weeks, rising to a peak this week'
          >
            {SCAN_WEEKS.map((w) => (
              <div key={w.week} className={styles.chartCol}>
                <span
                  className={w.current ? styles.barCurrent : styles.bar}
                  style={{ height: `${w.value}%` }}
                />
                <span className={styles.chartTick}>{w.week}</span>
              </div>
            ))}
          </div>
          <p className={styles.chartStat}>
            <span className={styles.chartStatValue}>94.2%</span>
            <span className={styles.chartStatLabel}>
              scan-verified delivery, trailing 8 weeks
            </span>
          </p>
        </article>
      </div>
    </section>
  );
}
