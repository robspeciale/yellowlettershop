'use client';

import * as React from 'react';
import tokens from './tokens.module.css';
import tape from './tape.module.css';
import styles from './styletile.module.css';
import { Reveal } from './reveal';
import { TapeButton } from './tape-button';
import { BRAND_SWATCHES, MATERIAL_SWATCHES, RATE_ROWS } from './sample-data';

/**
 * TEMPORARY — dev-only concept route (round 4, "parcel-post").
 *
 * The PACKING SLIP: this direction's style tile. Tape-strip swatches for
 * all five brand yellows (click to copy hex), material swatches, the
 * label type scale, live + static button specimens (default/hover/
 * pressed), and the quiet dense postage rate card.
 */

function Swatch({ name, hex, note }: { name: string; hex: string; note: string }) {
  const [copied, setCopied] = React.useState(false);
  return (
    <button
      type='button'
      className={styles.swatch}
      onClick={() => {
        void navigator.clipboard?.writeText(hex).catch(() => undefined);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 1400);
      }}
      aria-label={`Copy ${name} ${hex}`}
    >
      <span
        className={styles.swatchTape}
        style={{ background: `linear-gradient(180deg, ${hex}, ${hex}e6)` }}
        aria-hidden='true'
      />
      <span className={styles.swatchName}>{name}</span>
      <span className={styles.swatchHex}>{copied ? 'COPIED ✓' : hex}</span>
      <span className={styles.swatchNote}>{note}</span>
    </button>
  );
}

export function StyleTile() {
  return (
    <section id='packing-slip' className={styles.section}>
      <div className={tokens.frame}>
        <Reveal>
          <header className={styles.header}>
            <span className={tokens.kicker}>
              <span className={tokens.kickerBox} aria-hidden='true' />
              Style tile — direction spec
            </span>
            <h2 className={styles.title}>Packing slip</h2>
          </header>
        </Reveal>

        <div className={styles.grid}>
          <Reveal order={0} className={`${styles.cell} ${styles.spanSwatch}`}>
            <div className={styles.cellHead}>
              <span className={styles.cellTitle}>Tape stock — brand yellows</span>
              <span className={styles.cellMeta}>Click to copy hex</span>
            </div>
            <div className={styles.swatchRow}>
              {BRAND_SWATCHES.map((s) => (
                <Swatch key={s.hex} {...s} />
              ))}
            </div>
            <div className={styles.materialRow}>
              {MATERIAL_SWATCHES.map((s) => (
                <Swatch key={s.hex} {...s} />
              ))}
            </div>
          </Reveal>

          <Reveal order={1} className={`${styles.cell} ${styles.spanType}`}>
            <div className={styles.cellHead}>
              <span className={styles.cellTitle}>Label type</span>
              <span className={styles.cellMeta}>Oswald · Barlow · Share Tech</span>
            </div>
            <div className={styles.typeRow}>
              <span className={styles.typeMeta}>Display / Oswald 700 / 44-96</span>
              <span className={styles.typeDisplayXL}>Packed &amp; posted</span>
            </div>
            <div className={styles.typeRow}>
              <span className={styles.typeMeta}>Heading / Oswald 600 / 26</span>
              <span className={styles.typeDisplayM}>Manifest sheet 2026-07</span>
            </div>
            <div className={styles.typeRow}>
              <span className={styles.typeMeta}>Body / Barlow 400-600 / 15</span>
              <span className={styles.typeBody}>
                Upload the list, pick the piece — we validate, print, pack and
                hand every letter to USPS with tracking on.
              </span>
            </div>
            <div className={styles.typeRow}>
              <span className={styles.typeMeta}>Code / Share Tech Mono / 13</span>
              <span className={styles.typeMono}>9400 1102 0483 7712 4812 09 · WT 128.4 KG</span>
            </div>
          </Reveal>

          <Reveal order={2} className={`${styles.cell} ${styles.spanBtns}`}>
            <div className={styles.cellHead}>
              <span className={styles.cellTitle}>Button specimens</span>
              <span className={styles.cellMeta}>Top rows are live</span>
            </div>
            <div className={styles.btnRows}>
              <div className={styles.btnRow}>
                <span className={styles.stateTag}>Live</span>
                <TapeButton arrow={false}>Seal the order</TapeButton>
                <a className={tape.stampBtn} href='#dock'>
                  Get a quote
                </a>
              </div>
              <div className={styles.btnRow} aria-hidden='true'>
                <span className={styles.stateTag}>Hover</span>
                <span className={`${tape.tapeBtn} ${styles.specTapeHover}`}>
                  <span className={tape.tapeBtnLabel}>Seal the order</span>
                </span>
                <span className={`${tape.stampBtn} ${styles.specStampHover}`}>
                  Get a quote
                </span>
              </div>
              <div className={styles.btnRow} aria-hidden='true'>
                <span className={styles.stateTag}>Pressed</span>
                <span className={`${tape.tapeBtn} ${styles.specTapePressed}`}>
                  <span className={tape.tapeBtnLabel}>Seal the order</span>
                </span>
                <span className={`${tape.stampBtn} ${styles.specStampPressed}`}>
                  Get a quote
                </span>
              </div>
            </div>
          </Reveal>

          <Reveal order={3} className={`${styles.cell} ${styles.spanTable}`} as='div'>
            <div id='rates' className={styles.cellHead}>
              <span className={styles.cellTitle}>Rate card — per piece</span>
              <span className={styles.cellMeta}>Postage + print · USD</span>
            </div>
            <div className={styles.rateTableWrap}>
              <table className={styles.rateTable}>
                <thead>
                  <tr>
                    <th>Piece</th>
                    <th>Size</th>
                    <th>Postage</th>
                    <th>Print</th>
                    <th>@1k</th>
                    <th>@5k</th>
                    <th>@10k</th>
                  </tr>
                </thead>
                <tbody>
                  {RATE_ROWS.map((r) => (
                    <tr key={`${r.piece}-${r.size}`}>
                      <td>{r.piece}</td>
                      <td>{r.size}</td>
                      <td>{r.postage}</td>
                      <td>{r.print}</td>
                      <td>{r.qty1k}</td>
                      <td>{r.qty5k}</td>
                      <td>{r.qty10k}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className={styles.rateFoot}>
              Transactional pricing — no subscriptions. Postage at 2026 USPS
              commercial rates; volume tiers applied automatically.
            </div>
          </Reveal>
        </div>
      </div>
    </section>
  );
}
