'use client';

// TEMPORARY — dev-only concept route (round 3, "signal-press").
// Style tile: all five brand yellows + ink/paper with hex labels (hover =
// sheen sweep + lift), type scale rows that paint a yellow highlight on
// hover, a letterpress button specimen set with forced hover/pressed
// states, and a dense quiet orders table.

import * as React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { GridLines } from './grid-lines';
import { SectionTag, StatusChip } from './marks';
import { ORDERS } from './sample-data';
import tokens from './tokens.module.css';
import tableStyles from './ops-tables.module.css';
import styles from './style-tile.module.css';

interface Swatch {
  name: string;
  hex: string;
  note: string;
  dark?: boolean;
  bordered?: boolean;
}

const SWATCHES: Swatch[] = [
  { name: 'Signal / logo', hex: '#FBD364', note: 'dominant zones' },
  { name: 'Hover', hex: '#F6CF62', note: 'interactive hover' },
  { name: 'CTA', hex: '#E0B431', note: 'buttons · edges' },
  { name: 'Yellow 400', hex: '#FACC15', note: 'marks on ink' },
  { name: 'Yellow 500', hex: '#EAB308', note: 'rules · focus' },
  { name: 'Warm ink', hex: '#16150F', note: 'type · shadows', dark: true },
  { name: 'Paper', hex: '#FFFFFF', note: 'data ground', bordered: true },
];

const TYPE_ROWS = [
  { label: 'Display / Anton', size: '96', sample: 'Pressed.', cls: 'typeDisplay' },
  { label: 'Heading / Anton', size: '40', sample: 'The press floor, live.', cls: 'typeHeading' },
  { label: 'Body / Archivo', size: '16', sample: 'Feed it a list. We press, validate, and post every piece.', cls: 'typeBody' },
  { label: 'Meta / IBM Plex Mono', size: '11', sample: 'YLS-88214-TPA · INDUCTION SCAN 07/05 09:41', cls: 'typeMono' },
] as const;

const VIEWPORT = { once: true, margin: '-80px 0px' } as const;
const EASE: [number, number, number, number] = [0.65, 0, 0.15, 1];

export function StyleTile() {
  const reduced = useReducedMotion() ?? false;

  const rise = (delay: number) => ({
    initial: reduced ? undefined : { opacity: 0, y: 26 },
    whileInView: reduced ? undefined : { opacity: 1, y: 0 },
    viewport: VIEWPORT,
    transition: { duration: 0.5, delay, ease: EASE },
  });

  return (
    <section id='system' className={`${tokens.frame} ${styles.section}`}>
      <GridLines />
      <div className={tokens.grid12}>
        <motion.header className={styles.head} {...rise(0)}>
          <SectionTag index='03' label='DESIGN SYSTEM' />
          <h2 className={styles.title}>The signal-press spec.</h2>
          <p className={styles.lede}>
            Yellow zones snap to the grid. Ink carries the words on a
            letterpress shadow. White goes quiet for data — every state is a
            press state.
          </p>
        </motion.header>

        <motion.div className={`${styles.card} ${styles.cardSwatches}`} {...rise(0.05)}>
          <span className={styles.cardLabel}>Color / brand yellows</span>
          <div className={styles.swatches}>
            {SWATCHES.map((swatch) => (
              <button type='button' key={swatch.hex} className={styles.swatch}>
                <span
                  className={styles.swatchBlock}
                  data-bordered={swatch.bordered || undefined}
                  style={{ background: swatch.hex }}
                >
                  <i className={styles.sheen} aria-hidden='true' />
                  <em data-dark={swatch.dark || undefined}>{swatch.hex}</em>
                </span>
                <strong>{swatch.name}</strong>
                <span className={styles.swatchNote}>{swatch.note}</span>
              </button>
            ))}
          </div>
        </motion.div>

        <motion.div className={styles.card} {...rise(0.1)}>
          <span className={styles.cardLabel}>Type scale</span>
          <div className={styles.typeRows}>
            {TYPE_ROWS.map((row) => (
              <div key={row.label} className={styles.typeRow} tabIndex={0}>
                <span className={styles.typeMeta}>
                  {row.label}
                  <b>{row.size}px</b>
                </span>
                <span className={`${styles.typeSample} ${styles[row.cls] ?? ''}`}>
                  {row.sample}
                </span>
              </div>
            ))}
          </div>
        </motion.div>

        <motion.div className={styles.card} {...rise(0.15)}>
          <span className={styles.cardLabel}>Actions — letterpress states</span>
          <div className={styles.specimenLive}>
            <button type='button' className={tokens.btnCta}>
              Approve proof
            </button>
            <button type='button' className={tokens.btnInk}>
              Start a campaign
            </button>
            <button type='button' className={tokens.btnOutline}>
              Browse templates
            </button>
            <button type='button' className={tokens.btnQuiet}>
              Track a piece →
            </button>
          </div>
          <div className={styles.specimenStates}>
            {(['default', 'hover', 'pressed'] as const).map((state) => (
              <div key={state} className={styles.stateCol}>
                <span
                  className={`${tokens.btnCta} ${
                    state === 'hover' ? tokens.isHover : ''
                  } ${state === 'pressed' ? tokens.isPressed : ''} ${styles.stateBtn}`}
                >
                  Approve
                </span>
                <span
                  className={`${tokens.btnInk} ${
                    state === 'hover' ? tokens.isHover : ''
                  } ${state === 'pressed' ? tokens.isPressed : ''} ${styles.stateBtn}`}
                >
                  Start
                </span>
                <span className={styles.stateLabel}>{state}</span>
              </div>
            ))}
          </div>
          <p className={styles.specimenNote}>
            Hover lifts the slug 1px; press drives it 3px into the sheet and
            the shadow collapses. Focus rings are #EAB308, offset 3px.
          </p>
        </motion.div>

        <motion.div className={styles.tableCard} {...rise(0.1)}>
          <div className={styles.tableHead}>
            <span className={styles.cardLabel}>Orders — dense data check</span>
            <span className={styles.tableMeta}>6 OF 214 ROWS · SYSTEM GOES QUIET</span>
          </div>
          <div className={tableStyles.scroll}>
            <table className={tableStyles.table}>
              <thead>
                <tr>
                  <th className={tableStyles.thRun}>Order</th>
                  <th>Campaign</th>
                  <th>Product</th>
                  <th className={tableStyles.thRight}>Qty</th>
                  <th>Status</th>
                  <th>Tracking</th>
                  <th className={tableStyles.thRight}>Total</th>
                </tr>
              </thead>
              <tbody>
                {ORDERS.map((order) => (
                  <tr key={order.id} className={tableStyles.row} tabIndex={0}>
                    <td className={tableStyles.tdRun}>
                      <span className={tableStyles.stampEdge} aria-hidden='true' />
                      <span className={tableStyles.runChip}>{order.id}</span>
                    </td>
                    <td className={tableStyles.tdStrong}>{order.campaign}</td>
                    <td>{order.product}</td>
                    <td className={`${tableStyles.tdMono} ${tableStyles.tdRight}`}>
                      {order.qty}
                    </td>
                    <td>
                      <StatusChip status={order.status} />
                    </td>
                    <td className={tableStyles.tdMono}>{order.tracking}</td>
                    <td className={`${tableStyles.tdMono} ${tableStyles.tdRight}`}>
                      {order.total}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
