import * as React from 'react';
import tokens from './print-studio-tokens.module.css';
import styles from './print-studio.module.css';

interface SwatchDef {
  name: string;
  role: string;
  varName: string;
}

const SWATCHES: SwatchDef[] = [
  { name: 'Paper', role: 'Base surface', varName: '--ps-paper' },
  { name: 'Paper Raised', role: 'Cards, panels', varName: '--ps-paper-raised' },
  { name: 'Ink', role: 'Primary text', varName: '--ps-ink' },
  { name: 'Ink Soft', role: 'Secondary text', varName: '--ps-ink-soft' },
  { name: 'Oxblood', role: 'Primary ink accent', varName: '--ps-oxblood' },
  { name: 'Indigo', role: 'Second plate', varName: '--ps-indigo' },
  { name: 'Brass', role: 'Foil, sparingly', varName: '--ps-brass' },
];

interface TypeRow {
  sample: string;
  className: string;
  label: string;
}

const TYPE_ROWS: TypeRow[] = [
  { sample: 'Every letter, set like it matters', className: tokens.h1, label: 'Display / Fraunces 560' },
  { sample: 'Inspect the piece before it ships', className: tokens.h2, label: 'H2 / Fraunces 540' },
  { sample: 'No. 03 — Signature moment', className: tokens.h3, label: 'H3 / Fraunces 520' },
  { sample: 'A concept built on the physical craft of direct mail.', className: tokens.bodyLg, label: 'Body Large / Work Sans' },
  { sample: 'Every stock swap changes real physical properties.', className: tokens.body, label: 'Body / Work Sans' },
  { sample: 'PLATE 01 / 03 · PRINT STUDIO', className: tokens.mono, label: 'Mono label / IBM Plex Mono' },
];

/** Primitives showcase — colors, type scale, buttons, cards. */
export function StyleTile() {
  return (
    <section className={styles.section} aria-labelledby="style-tile-heading">
      <div className={styles.sectionHead}>
        <span className={tokens.eyebrow}>No. 02 — The Style Tile</span>
        <h2 id="style-tile-heading" className={tokens.h2}>
          Primitives, not decoration
        </h2>
        <p className={`${tokens.bodyLg} ${styles.sectionLede}`}>
          One spot-ink accent, a display/body serif-and-grotesk pairing, and
          near-sharp corners throughout — every surface here is built from
          the same six variables.
        </p>
      </div>

      <div className={styles.tileBlock}>
        <span className={`${tokens.mono} ${styles.tileBlockLabel}`}>Color</span>
        <div className={styles.swatchGrid}>
          {SWATCHES.map((s) => (
            <div key={s.varName} className={styles.swatchCard}>
              <span
                className={styles.swatchChip}
                style={{ background: `var(${s.varName})` }}
                aria-hidden
              />
              <span className={styles.swatchName}>{s.name}</span>
              <span className={tokens.caption}>{s.role}</span>
              <span className={`${tokens.mono} ${styles.swatchVar}`}>{s.varName}</span>
            </div>
          ))}
        </div>
      </div>

      <div className={styles.tileBlock}>
        <span className={`${tokens.mono} ${styles.tileBlockLabel}`}>Type scale</span>
        <div className={styles.typeScaleList}>
          {TYPE_ROWS.map((row) => (
            <div key={row.label} className={styles.typeScaleRow}>
              <span className={row.className}>{row.sample}</span>
              <span className={`${tokens.mono} ${styles.typeScaleTag}`}>{row.label}</span>
            </div>
          ))}
        </div>
      </div>

      <div className={styles.tileBlock}>
        <span className={`${tokens.mono} ${styles.tileBlockLabel}`}>Buttons</span>
        <div className={styles.buttonRow}>
          <button type="button" className={`${tokens.btn} ${tokens.btnPrimary}`}>
            Approve proof
          </button>
          <button type="button" className={`${tokens.btn} ${tokens.btnSecondary}`}>
            Request changes
          </button>
          <button type="button" className={`${tokens.btn} ${tokens.btnGhost}`}>
            View history
          </button>
          <button type="button" className={`${tokens.btn} ${tokens.btnPrimary}`} disabled>
            Disabled
          </button>
        </div>
      </div>

      <div className={styles.tileBlock}>
        <span className={`${tokens.mono} ${styles.tileBlockLabel}`}>Cards</span>
        <div className={styles.cardGrid}>
          <article className={`${tokens.card} ${styles.demoCard}`}>
            <span className={`${tokens.mono} ${styles.demoCardTag}`}>Order 40213</span>
            <h3 className={tokens.h3}>Fall listing postcard</h3>
            <p className={tokens.body}>4,200 pieces · Cotton Bright · First class</p>
          </article>
          <article className={`${tokens.card} ${styles.demoCard}`}>
            <span className={`${tokens.mono} ${styles.demoCardTag}`}>Order 40214</span>
            <h3 className={tokens.h3}>Just-sold letter</h3>
            <p className={tokens.body}>860 pieces · Pearl Duplex · Standard</p>
          </article>
          <article className={`${tokens.card} ${styles.demoCard}`}>
            <span className={`${tokens.mono} ${styles.demoCardTag}`}>Order 40215</span>
            <h3 className={tokens.h3}>Farm campaign, wave 3</h3>
            <p className={tokens.body}>12,000 pieces · Textured Fiber · First class</p>
          </article>
        </div>
      </div>
    </section>
  );
}
