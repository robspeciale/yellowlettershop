'use client';

/**
 * TEMPORARY — dev-only concept route ("golden-standard"), not shipping UI.
 * Style tile: copyable brand swatches (all 5 brand golds + neutrals with
 * hex labels), type scale, button specimen set (default/hover/pressed),
 * gold-pour input, springy gold toggle, and a quiet dense ZIP table
 * proving the system settles down for data.
 */

import * as React from 'react';

import { ZIP_ROWS } from './sample-data';
import tokens from './gs-tokens.module.css';
import product from './gs-product.module.css';
import styles from './gs-styletile.module.css';
import controls from './gs-controls.module.css';

interface Swatch {
  name: string;
  hex: string;
  role: string;
  fill: string;
}

const SWATCHES: readonly Swatch[] = [
  { name: 'Logo Gold', hex: '#FBD364', role: 'standing panels, pills, light', fill: '#fbd364' },
  { name: 'Hover Gold', hex: '#F6CF62', role: 'hover wash', fill: '#f6cf62' },
  { name: 'Sun 400', hex: '#FACC15', role: 'data-viz accent', fill: '#facc15' },
  { name: 'CTA Gold', hex: '#E0B431', role: 'gilded edges, focus', fill: '#e0b431' },
  { name: 'Deep Gold', hex: '#EAB308', role: 'numerals, sparklines', fill: '#eab308' },
  { name: 'Ink', hex: '#211C11', role: 'primary actions, headlines', fill: '#211c11' },
  { name: 'Ink Soft', hex: '#4A4437', role: 'body text', fill: '#4a4437' },
  { name: 'Muted', hex: '#7D7466', role: 'captions, hints', fill: '#7d7466' },
  { name: 'Ground', hex: '#FBF8F1', role: 'page — warm daylight', fill: '#fbf8f1' },
  { name: 'Glass', hex: '#FFF · 78%', role: 'cards', fill: 'rgba(255,255,255,0.78)' },
];

function SwatchGrid() {
  const [copied, setCopied] = React.useState<string | null>(null);

  const copy = React.useCallback((swatch: Swatch) => {
    const hex = swatch.hex.split(' ')[0];
    if (navigator.clipboard?.writeText) {
      void navigator.clipboard.writeText(hex).catch(() => undefined);
    }
    setCopied(swatch.name);
    window.setTimeout(
      () => setCopied((current) => (current === swatch.name ? null : current)),
      1400
    );
  }, []);

  return (
    <div className={styles.swatchGrid}>
      {SWATCHES.map((swatch) => {
        const isCopied = copied === swatch.name;
        return (
          <button
            key={swatch.name}
            type="button"
            className={`${styles.swatch} ${isCopied ? styles.swatchCopied : ''}`}
            onClick={() => copy(swatch)}
            title={`Copy ${swatch.hex}`}
          >
            <span
              className={styles.swatchChip}
              style={{ background: swatch.fill }}
              aria-hidden
            />
            <span>
              <span className={styles.swatchName}>{swatch.name}</span>
              <span className={styles.swatchHex}>
                {isCopied ? 'Copied ✓' : swatch.hex}
              </span>
              <span className={styles.swatchRole}>{swatch.role}</span>
            </span>
          </button>
        );
      })}
    </div>
  );
}

function TypeScale() {
  return (
    <div>
      <div className={styles.typeRow}>
        <span className={styles.typeMeta}>Display · Onest 600 · −3.5%</span>
        <div className={styles.typeDisplay}>The golden standard</div>
      </div>
      <div className={styles.typeRow}>
        <span className={styles.typeMeta}>Heading · Onest 600 · −2%</span>
        <div className={styles.typeH2}>Campaign performance</div>
      </div>
      <div className={styles.typeRow}>
        <span className={styles.typeMeta}>Body · Albert Sans 400 · 16/26</span>
        <p className={styles.typeBody}>
          Upload a list, personalize every letter, and follow each piece to
          the doorstep.
        </p>
      </div>
      <div className={styles.typeRow}>
        <span className={styles.typeMeta}>Caption · Albert Sans 600</span>
        <span className={styles.typeCaption}>Response rate · 90 days</span>
      </div>
    </div>
  );
}

function ActionSpecimens() {
  const [on, setOn] = React.useState(true);

  return (
    <div>
      <div className={styles.specimenRow}>
        <button type="button" className={tokens.btnPrimary}>
          <span className={tokens.btnLabel}>Start a campaign</span>
        </button>
        <button type="button" className={tokens.btnPrimary} data-spec="hover">
          <span className={tokens.btnLabel}>Hover — gold fills</span>
        </button>
        <button type="button" className={tokens.btnPrimary} data-spec="pressed">
          <span className={tokens.btnLabel}>Pressed — dimple</span>
        </button>
        <button type="button" className={tokens.btnQuiet}>
          <span className={tokens.btnLabel}>View proofs</span>
        </button>
        <p className={styles.specimenNote}>
          Ink vessel, liquid gold pours up on hover, press sinks with a
          dimple. Quiet secondary takes a warm wash and a gilded border.
        </p>
      </div>
      <div className={styles.specimenRow}>
        <span className={styles.field}>
          <input
            className={styles.input}
            type="text"
            name="gs-search-specimen"
            placeholder="Search campaigns, orders, lists…"
            aria-label="Search specimen"
          />
        </span>
        <p className={styles.specimenNote}>
          Focus pours a gold underline left to right. Tab to it.
        </p>
      </div>
      <div className={styles.specimenRow}>
        <button
          type="button"
          role="switch"
          aria-checked={on}
          aria-label="USPS tracking included"
          className={on ? controls.toggleOn : controls.toggle}
          onClick={() => setOn((v) => !v)}
        >
          <span className={controls.toggleKnob} aria-hidden />
        </button>
        <span className={controls.toggleLabel}>
          USPS tracking included — springy, lands with a wobble
        </span>
      </div>
    </div>
  );
}

function QuietTable() {
  return (
    <div className={controls.quietTableWrap}>
      <table className={controls.quietTable}>
        <thead>
          <tr>
            <th scope="col">ZIP</th>
            <th scope="col">City</th>
            <th scope="col" className={controls.quietNum}>
              Pieces
            </th>
            <th scope="col" className={controls.quietNum}>
              Scanned
            </th>
            <th scope="col" className={controls.quietNum}>
              Delivered
            </th>
          </tr>
        </thead>
        <tbody>
          {ZIP_ROWS.map((row) => (
            <tr key={row.zip}>
              <td className={controls.quietStrong}>{row.zip}</td>
              <td>{row.city}</td>
              <td className={controls.quietNum}>{row.pieces}</td>
              <td className={controls.quietNum}>{row.scanned}</td>
              <td className={`${controls.quietNum} ${controls.quietStrong}`}>
                {row.delivered}
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function StyleTile() {
  return (
    <div className={styles.tileGrid}>
      <div className={`${product.glassCard} ${styles.tileCard}`}>
        <p className={styles.tileLabel}>
          Swatches — click any to copy its hex
        </p>
        <SwatchGrid />
      </div>

      <div className={`${product.glassCard} ${styles.tileCard}`}>
        <p className={styles.tileLabel}>Type scale — Onest · Albert Sans</p>
        <TypeScale />
      </div>

      <div className={`${product.glassCard} ${styles.tileCard}`}>
        <p className={styles.tileLabel}>Actions &amp; controls</p>
        <ActionSpecimens />
      </div>

      <div className={`${product.glassCard} ${styles.tileCard}`}>
        <p className={styles.tileLabel}>
          Dense data — the system goes quiet
        </p>
        <QuietTable />
      </div>
    </div>
  );
}
