import * as React from 'react';
import { DenseTable } from './dense-table';
import { GridLines } from './grid-lines';
import { Kicker, Reveal } from './kicker';
import tokens from './tokens.module.css';
import styles from './tile.module.css';

/**
 * TEMPORARY — dev-only concept route (round 3, "kinetic-post").
 * Style tile: swatches (chips flip like flap tiles to reveal their hex),
 * the type scale, the full button specimen set including a pressed state,
 * and one dense table proving the system goes quiet for data.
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
  { name: 'Ink', hex: '#101113', note: 'type · board tiles', lightInk: true },
  { name: 'Logo yellow', hex: '#FBD364', note: 'the mark · flap flash' },
  { name: 'Hover', hex: '#F6CF62', note: 'hover states' },
  { name: 'CTA', hex: '#E0B431', note: 'underlines · wipes' },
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
  { role: 'Poster', sample: 'Dear MARIA,', cls: 'tPoster', spec: 'Archivo · 36–92 / 1.04 / −3.5% / 800' },
  { role: 'Display', sample: 'Dispatch board', cls: 'tDisplay', spec: 'Archivo · 38 / 1.08 / −2.5% / 800' },
  { role: 'Heading', sample: 'Proof approved', cls: 'tHeading', spec: 'Archivo · 22 / 1.2 / −1.5% / 700' },
  { role: 'Body', sample: 'Every row of your list becomes one unique mail piece.', cls: 'tBody', spec: 'Archivo · 15.5 / 1.65 / 0 / 400' },
  { role: 'Numeral', sample: '4,812 · 94.2% · $3,271.16', cls: 'tNumeral', spec: 'Plex Mono · tnum / 600 — flaps + odometers' },
  { role: 'Label', sample: 'SCAN-VERIFIED DELIVERY', cls: 'tLabel', spec: 'Archivo · 11 / 1.3 / +14% / 600 · caps' },
];

export function StyleTile() {
  return (
    <section id='system' className={`${tokens.frame} ${styles.tile}`}>
      <GridLines />

      <div className={styles.head}>
        <Kicker
          text='System — style tile'
          right='Archivo + Plex Mono · 12 columns · motion = machinery'
        />
      </div>

      <div className={tokens.grid12}>
        <Reveal className={styles.blockFull}>
          <h3 className={styles.blockTitle}>Color — hover a chip to flip its hex</h3>
          <ul className={styles.swatches}>
            {SWATCHES.map((s) => (
              <li key={s.hex} className={styles.swatch} tabIndex={0}>
                <span className={styles.chipFlip} aria-hidden='true'>
                  <span className={styles.chipInner}>
                    <span
                      className={styles.chipFace}
                      style={{ background: s.hex }}
                      data-light-ink={s.lightInk ? 'true' : undefined}
                    />
                    <span className={styles.chipBack}>{s.hex}</span>
                  </span>
                </span>
                <span className={styles.swatchName}>{s.name}</span>
                <span className={styles.swatchHex}>{s.hex}</span>
                <span className={styles.swatchNote}>{s.note}</span>
              </li>
            ))}
          </ul>
        </Reveal>

        <Reveal className={styles.blockHalf} delay={0.06}>
          <h3 className={styles.blockTitle}>Buttons — hover wipes the bar up; press drops 2px</h3>
          <div className={styles.buttonRow}>
            <div className={styles.buttonSpec}>
              <button type='button' className={tokens.btnInk}>
                Start a campaign
              </button>
              <span className={styles.specLine}>ink · yellow wipes up behind label</span>
            </div>
            <div className={styles.buttonSpec}>
              <button type='button' className={tokens.btnGhost}>
                See pricing
              </button>
              <span className={styles.specLine}>ghost · hover-yellow wipe</span>
            </div>
            <div className={styles.buttonSpec}>
              <button type='button' className={tokens.btnQuiet}>
                Sign in
              </button>
              <span className={styles.specLine}>quiet · CTA underline slides</span>
            </div>
            <div className={styles.buttonSpec}>
              <span className={tokens.btnPressedSpec} aria-hidden='true'>
                Start a campaign
              </span>
              <span className={styles.specLine}>pressed — hard 2px detent, no easing</span>
            </div>
            <div className={styles.buttonSpec}>
              <button type='button' className={tokens.btnDisabled} disabled>
                Awaiting proof
              </button>
              <span className={styles.specLine}>disabled</span>
            </div>
          </div>
        </Reveal>

        <Reveal className={styles.blockHalf} delay={0.12}>
          <h3 className={styles.blockTitle}>Motion rules</h3>
          <ul className={styles.motionList}>
            <li className={styles.motionRow}>
              <span className={styles.motionName}>Flap</span>
              <span className={styles.motionSpec}>
                rotateX halves · 150ms ease-in / ease-out · 46ms stagger
              </span>
            </li>
            <li className={styles.motionRow}>
              <span className={styles.motionName}>Odometer</span>
              <span className={styles.motionSpec}>
                translateY digit strips · 1.05s + 0.16s per digit
              </span>
            </li>
            <li className={styles.motionRow}>
              <span className={styles.motionName}>Wipe</span>
              <span className={styles.motionSpec}>
                scaleY from bottom · 300ms · cubic-bezier(.65,0,.15,1)
              </span>
            </li>
            <li className={styles.motionRow}>
              <span className={styles.motionName}>Press</span>
              <span className={styles.motionSpec}>
                translateY(2px), transition none — a detent, not an ease
              </span>
            </li>
            <li className={styles.motionRow}>
              <span className={styles.motionName}>Reduced</span>
              <span className={styles.motionSpec}>
                prefers-reduced-motion ⇒ static tiles, final values, no cycling
              </span>
            </li>
          </ul>
        </Reveal>

        <Reveal className={styles.blockFull} delay={0.06}>
          <h3 className={styles.blockTitle}>Type scale — two families, six roles</h3>
          <ul className={styles.typeList}>
            {TYPE_SCALE.map((t) => (
              <li key={t.role} className={styles.typeRow} tabIndex={0}>
                <span className={styles.typeRole}>{t.role}</span>
                <span className={`${styles.typeSample} ${styles[t.cls] ?? ''}`}>
                  {t.sample}
                </span>
                <span className={styles.typeSpec}>{t.spec}</span>
              </li>
            ))}
          </ul>
        </Reveal>

        <Reveal className={styles.blockFull} delay={0.06}>
          <h3 className={styles.blockTitle}>
            Dense table — recent orders (the system goes quiet; only the row
            number flips)
          </h3>
          <DenseTable />
        </Reveal>
      </div>
    </section>
  );
}
