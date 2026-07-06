'use client';

// signal-yellow concept — operations strip: white "utility zone" proving the
// system on real product content (stat tiles, active campaigns, dispatch
// log). Dev-only.

import * as React from 'react';
import { CornerTicks, SectionTag, StampChip, StatusChip } from './marks';
import { CAMPAIGNS, DISPATCH_LOG, STAT_TILES } from './ops-data';
import styles from './ops-strip.module.css';

export function OpsStrip() {
  return (
    <section id='operations' className={styles.section}>
      <div className={styles.inner}>
        <header className={styles.head}>
          <div>
            <SectionTag index='02' label='OPERATIONS' />
            <h2 className={styles.title}>
              Every piece tracked
              <br />
              like freight.
            </h2>
          </div>
          <p className={styles.lede}>
            One manifest per campaign. Validation, print, induction, and delivery
            scans roll up to the same board your whole team reads — white zones for
            data, yellow for what needs you.
          </p>
        </header>

        <div className={styles.tiles}>
          {STAT_TILES.map((tile) => (
            <div key={tile.label} className={styles.tile}>
              <CornerTicks />
              <span className={styles.tileLabel}>{tile.label}</span>
              <span className={styles.tileValue}>{tile.value}</span>
              <span className={styles.tileDelta}>{tile.delta}</span>
            </div>
          ))}
        </div>

        <div className={styles.boards}>
          <div className={styles.board}>
            <div className={styles.boardHead}>
              <span>Active campaigns</span>
              <span className={styles.boardMeta}>4 OF 31 SHOWN</span>
            </div>
            <ul className={styles.campaignList}>
              {CAMPAIGNS.map((row) => (
                <li key={row.name} className={styles.campaignRow}>
                  <div className={styles.campaignName}>
                    <strong>{row.name}</strong>
                    <span>{row.owner}</span>
                  </div>
                  <StampChip label={row.product} />
                  <span className={styles.qty}>{row.qty} pcs</span>
                  <div
                    className={styles.progress}
                    role='progressbar'
                    aria-valuenow={row.progress}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label={`${row.name} progress`}
                  >
                    <span style={{ width: `${row.progress}%` }} />
                  </div>
                  <StatusChip status={row.status} />
                </li>
              ))}
            </ul>
          </div>

          <div className={styles.board}>
            <div className={styles.boardHead}>
              <span>Dispatch log</span>
              <span className={styles.boardMeta}>LAST 48 HRS</span>
            </div>
            <ul className={styles.logList}>
              {DISPATCH_LOG.map((row) => (
                <li key={`${row.tracking}-${row.stamp}`} className={styles.logRow}>
                  <span className={styles.logTracking}>{row.tracking}</span>
                  <div className={styles.logEvent}>
                    <strong>{row.event}</strong>
                    <span>{row.campaign}</span>
                  </div>
                  <span className={styles.logStamp}>{row.stamp}</span>
                  <StatusChip status={row.status} />
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </section>
  );
}
