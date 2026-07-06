'use client';

// signal-yellow concept — style tile: swatches, type scale, button variants
// (yellow-field + ink-outline), and a dense orders table proving data stays
// legible inside the system. Rendered on a yellow field with white utility
// cards. Dev-only.

import * as React from 'react';
import { SectionTag, StatusChip } from './marks';
import { ORDERS } from './ops-data';
import styles from './style-tile.module.css';

interface Swatch {
  name: string;
  hex: string;
  note: string;
  dark?: boolean;
  bordered?: boolean;
}

const SWATCHES: Swatch[] = [
  { name: 'Signal / logo', hex: '#FBD364', note: 'dominant surface' },
  { name: 'Hover', hex: '#F6CF62', note: 'interactive hover' },
  { name: 'CTA', hex: '#E0B431', note: 'buttons · fills' },
  { name: 'Yellow 400', hex: '#FACC15', note: 'marks on ink' },
  { name: 'Yellow 500', hex: '#EAB308', note: 'rules · accents' },
  { name: 'Warm ink', hex: '#1A150F', note: 'type · belts', dark: true },
  { name: 'Utility white', hex: '#FFFFFF', note: 'data zones', bordered: true },
];

const TYPE_ROWS = [
  { label: 'Display / Anton', size: '64', sample: 'Dispatch day', cls: 'typeDisplay' },
  { label: 'Heading / Anton', size: '36', sample: 'Proof approved', cls: 'typeHeading' },
  { label: 'Body / Archivo', size: '16', sample: 'Feed it a list. We print, validate, and move every piece.', cls: 'typeBody' },
  { label: 'Meta / IBM Plex Mono', size: '11', sample: 'YLS-88214-TPA · INDUCTION SCAN 07/05 09:41', cls: 'typeMono' },
] as const;

export function StyleTile() {
  return (
    <section id='system' className={styles.section}>
      <div className={styles.inner}>
        <header className={styles.head}>
          <SectionTag index='03' label='DESIGN SYSTEM' />
          <h2 className={styles.title}>The signal-yellow spec.</h2>
          <p className={styles.lede}>
            Yellow carries the brand. Ink carries the words. White carries the data.
            Everything else is a waybill rule or a barcode.
          </p>
        </header>

        <div className={styles.grid}>
          <div className={`${styles.card} ${styles.cardSwatches}`}>
            <span className={styles.cardLabel}>Color / surfaces</span>
            <div className={styles.swatches}>
              {SWATCHES.map((swatch) => (
                <div key={swatch.hex} className={styles.swatch}>
                  <span
                    className={styles.swatchBlock}
                    data-bordered={swatch.bordered || undefined}
                    style={{ background: swatch.hex }}
                  >
                    <em data-dark={swatch.dark || undefined}>{swatch.hex}</em>
                  </span>
                  <strong>{swatch.name}</strong>
                  <span className={styles.swatchNote}>{swatch.note}</span>
                </div>
              ))}
            </div>
          </div>

          <div className={styles.card}>
            <span className={styles.cardLabel}>Type scale</span>
            <div className={styles.typeRows}>
              {TYPE_ROWS.map((row) => (
                <div key={row.label} className={styles.typeRow}>
                  <span className={styles.typeMeta}>
                    {row.label}
                    <b>{row.size}px</b>
                  </span>
                  <span className={styles[row.cls]}>{row.sample}</span>
                </div>
              ))}
            </div>
          </div>

          <div className={styles.card}>
            <span className={styles.cardLabel}>Actions</span>
            <div className={styles.buttonRows}>
              <div className={styles.buttonRow}>
                <button type='button' className={styles.btnPrimary}>
                  Start a campaign
                </button>
                <span className={styles.buttonNote}>primary — ink on any field</span>
              </div>
              <div className={styles.buttonRow}>
                <button type='button' className={styles.btnCta}>
                  Approve proof
                </button>
                <span className={styles.buttonNote}>
                  yellow-field — #E0B431 → #F6CF62 on hover
                </span>
              </div>
              <div className={styles.buttonRow}>
                <button type='button' className={styles.btnOutline}>
                  Browse templates
                </button>
                <span className={styles.buttonNote}>ink-outline — secondary</span>
              </div>
              <div className={styles.buttonRow}>
                <button type='button' className={styles.btnGhost}>
                  Track a piece →
                </button>
                <span className={styles.buttonNote}>utility — mono, inline</span>
              </div>
            </div>
          </div>
        </div>

        <div className={styles.tableCard}>
          <div className={styles.tableHead}>
            <span>Orders — dense data check</span>
            <span className={styles.tableMeta}>6 OF 214 ROWS</span>
          </div>
          <div className={styles.tableScroll}>
            <table className={styles.table}>
              <thead>
                <tr>
                  <th>Order</th>
                  <th>Campaign</th>
                  <th>Product</th>
                  <th className={styles.thRight}>Qty</th>
                  <th>Status</th>
                  <th>Tracking</th>
                  <th className={styles.thRight}>Total</th>
                </tr>
              </thead>
              <tbody>
                {ORDERS.map((order) => (
                  <tr key={order.id}>
                    <td className={styles.tdMono}>{order.id}</td>
                    <td className={styles.tdStrong}>{order.campaign}</td>
                    <td>{order.product}</td>
                    <td className={`${styles.tdMono} ${styles.tdRight}`}>{order.qty}</td>
                    <td>
                      <StatusChip status={order.status} />
                    </td>
                    <td className={styles.tdMono}>{order.tracking}</td>
                    <td className={`${styles.tdMono} ${styles.tdRight}`}>{order.total}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      </div>
    </section>
  );
}
