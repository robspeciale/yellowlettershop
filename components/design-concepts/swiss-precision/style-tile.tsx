import * as React from 'react';
import { GridLines } from './grid-lines';
import { DenseTable } from './dense-table';
import tokens from './tokens.module.css';
import styles from './tile.module.css';

/**
 * TEMPORARY — dev-only concept route (round 2, "swiss-precision").
 * Style tile: swatches, the grid documented, the type scale, both button
 * variants, and one dense table sample.
 */

interface Swatch {
  name: string;
  hex: string;
  note: string;
  lightInk?: boolean;
}

const SWATCHES: readonly Swatch[] = [
  { name: 'Paper', hex: '#FFFFFF', note: 'ground' },
  { name: 'Paper 2', hex: '#F6F7F8', note: 'panel ground' },
  { name: 'Hairline', hex: '#E4E6EA', note: 'grid rules' },
  { name: 'Ink soft', hex: '#5B6066', note: 'secondary text', lightInk: true },
  { name: 'Ink', hex: '#101113', note: 'type · heavy rules', lightInk: true },
  { name: 'Logo yellow', hex: '#FBD364', note: 'the mark · highlights' },
  { name: 'CTA', hex: '#E0B431', note: 'active underlines' },
  { name: 'Hover', hex: '#F6CF62', note: 'hover states' },
  { name: 'Yellow 400', hex: '#FACC15', note: 'charts · accents' },
  { name: 'Yellow 500', hex: '#EAB308', note: 'focus ring' },
];

interface TypeRow {
  role: string;
  sample: string;
  cls: string;
  spec: string;
}

const TYPE_SCALE: readonly TypeRow[] = [
  { role: 'Poster', sample: 'Dear Maria,', cls: 'tPoster', spec: '40–108 / 1.02 / −4.2% / 700' },
  { role: 'Display', sample: 'Campaigns', cls: 'tDisplay', spec: '40 / 1.05 / −3.5% / 700' },
  { role: 'Heading', sample: 'Proof approved', cls: 'tHeading', spec: '22 / 1.2 / −2% / 600' },
  { role: 'Body', sample: 'Every row of your list becomes one unique mail piece.', cls: 'tBody', spec: '15.5 / 1.65 / 0 / 400' },
  { role: 'Label', sample: 'Scan-verified delivery', cls: 'tLabel', spec: '11 / 1.3 / +14% / 600 · caps' },
];

export function StyleTile() {
  return (
    <section className={`${tokens.frame} ${styles.tile}`}>
      <GridLines />

      <div className={styles.head}>
        <span className={tokens.kicker}>
          <span className={tokens.square} />
          System — style tile
        </span>
        <span className={styles.headRight}>
          Inter Tight · 12 columns · 8-pt base · yellow used surgically
        </span>
      </div>

      <div className={tokens.grid12}>
        {/* swatches */}
        <div className={styles.blockFull}>
          <h3 className={styles.blockTitle}>Color</h3>
          <ul className={styles.swatches}>
            {SWATCHES.map((s) => (
              <li key={s.hex} className={styles.swatch}>
                <span
                  className={styles.chip}
                  style={{ background: s.hex }}
                  data-light-ink={s.lightInk ? 'true' : undefined}
                />
                <span className={styles.swatchName}>{s.name}</span>
                <span className={styles.swatchHex}>{s.hex}</span>
                <span className={styles.swatchNote}>{s.note}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* the grid, documented */}
        <div className={styles.blockHalf}>
          <h3 className={styles.blockTitle}>The grid</h3>
          <div className={styles.gridDoc} aria-hidden='true'>
            {Array.from({ length: 12 }, (_, i) => (
              <span key={i} className={styles.gridDocCol} />
            ))}
          </div>
          <p className={styles.specLine}>
            12 columns · gutter 24 · margin 20–64 · every rule you see is the
            grid itself
          </p>
          <div className={styles.units} aria-hidden='true'>
            <span className={styles.u1} />
            <span className={styles.u2} />
            <span className={styles.u3} />
            <span className={styles.specLineInline}>8-pt base unit — 1× 2× 3×</span>
          </div>
        </div>

        {/* buttons */}
        <div className={styles.blockHalf}>
          <h3 className={styles.blockTitle}>Buttons</h3>
          <div className={styles.buttonRow}>
            <div className={styles.buttonSpec}>
              <button type='button' className={tokens.btnInk}>
                Start a campaign
              </button>
              <span className={styles.specLine}>ink solid · yellow bar on hover</span>
            </div>
            <div className={styles.buttonSpec}>
              <button type='button' className={tokens.btnMark}>
                See pricing
              </button>
              <span className={styles.specLine}>yellow-mark · square turns on hover</span>
            </div>
            <div className={styles.buttonSpec}>
              <button type='button' className={tokens.btnQuiet}>
                Sign in
              </button>
              <span className={styles.specLine}>quiet · CTA-yellow underline</span>
            </div>
            <div className={styles.buttonSpec}>
              <button type='button' className={tokens.btnDisabled} disabled>
                Awaiting proof
              </button>
              <span className={styles.specLine}>disabled</span>
            </div>
          </div>
        </div>

        {/* type scale */}
        <div className={styles.blockFull}>
          <h3 className={styles.blockTitle}>Type scale — one family, five roles</h3>
          <ul className={styles.typeList}>
            {TYPE_SCALE.map((t) => (
              <li key={t.role} className={styles.typeRow}>
                <span className={styles.typeRole}>{t.role}</span>
                <span className={`${styles.typeSample} ${styles[t.cls] ?? ''}`}>
                  {t.sample}
                </span>
                <span className={styles.typeSpec}>{t.spec}</span>
              </li>
            ))}
          </ul>
        </div>

        {/* dense table */}
        <div className={styles.blockFull}>
          <h3 className={styles.blockTitle}>Dense table — recent orders</h3>
          <DenseTable />
        </div>
      </div>
    </section>
  );
}
