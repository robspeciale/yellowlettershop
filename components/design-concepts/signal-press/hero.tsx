'use client';

// TEMPORARY — dev-only concept route (round 3, "signal-press").
// Hero: press headline (signature moment) on the left 8 columns, a massive
// logo-yellow zone snapped exactly to grid columns 9–12 carrying a waybill
// press-sheet specimen. Primary CTA is MAGNETIC (leans toward the cursor,
// springs back). Everything else fades up with staggered choreography.

import * as React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { GridLines } from './grid-lines';
import { PressHeadline } from './press-headline';
import { Magnetic } from './magnetic';
import { Barcode, SectionTag } from './marks';
import { HERO_META } from './sample-data';
import tokens from './tokens.module.css';
import styles from './hero.module.css';

const RISE = {
  initial: { opacity: 0, y: 22 },
  animate: { opacity: 1, y: 0 },
} as const;

const SHEET_FIELDS = [
  { k: 'FROM', v: 'YLS PLANT 2 — TAMPA, FL' },
  { k: 'TO', v: '{FirstName} {LastName}, {Street}' },
  { k: 'RUN', v: 'RUN-0311 · YELLOW LETTER #10' },
  { k: 'PIECES', v: '4,120 · INK: WARM BLACK + FBD364' },
] as const;

const EASE: [number, number, number, number] = [0.65, 0, 0.15, 1];

export function Hero() {
  const reduced = useReducedMotion() ?? false;
  const t = (delay: number) =>
    reduced ? { duration: 0 } : { duration: 0.55, delay, ease: EASE };

  return (
    <section className={`${tokens.frame} ${styles.hero}`}>
      <GridLines />
      <div className={tokens.grid12}>
        <motion.div className={styles.kickerRow} {...RISE} transition={t(0)}>
          <SectionTag index='01' label='PRESS ROOM' />
          <span className={styles.kickerRight}>
            ROUND 3 · SIGNAL-PRESS — FUSION OF SIGNAL-YELLOW × SWISS-PRECISION
          </span>
        </motion.div>

        <div className={styles.headlineCol}>
          <PressHeadline />
        </div>

        <motion.div className={styles.copyCol} {...RISE} transition={t(0.9)}>
          <p className={styles.lede}>
            Feed it a list. Yellow Letter Shop presses a personalized piece for
            every row — CASS-validated, proofed before ink, tracked from press
            to porch.
          </p>
          <div className={styles.ctaRow}>
            <Magnetic strength={12}>
              <button type='button' className={`${tokens.btnCta} ${styles.btnHero}`}>
                Start a campaign <span aria-hidden='true'>→</span>
              </button>
            </Magnetic>
            <button type='button' className={`${tokens.btnOutline} ${styles.btnHero}`}>
              Browse templates
            </button>
          </div>
          <ul className={styles.metaList}>
            {HERO_META.map((item, i) => (
              <motion.li key={item} {...RISE} transition={t(1.05 + i * 0.08)}>
                {item}
              </motion.li>
            ))}
          </ul>
        </motion.div>

        <motion.aside
          className={styles.yellowZone}
          initial={reduced ? false : { opacity: 0, x: 36 }}
          animate={{ opacity: 1, x: 0 }}
          transition={t(0.35)}
          aria-label='Press sheet specimen'
        >
          <i className={styles.tickTL} aria-hidden='true' />
          <i className={styles.tickBR} aria-hidden='true' />
          <span className={styles.zoneLabel}>PRESS SHEET — SPECIMEN</span>

          <div className={styles.sheet}>
            <div className={styles.sheetRows}>
              {SHEET_FIELDS.map((field) => (
                <div key={field.k} className={styles.sheetRow}>
                  <span className={styles.sheetKey}>{field.k}</span>
                  <span className={styles.sheetVal}>{field.v}</span>
                </div>
              ))}
            </div>
            <div className={styles.sheetFoot}>
              <Barcode className={styles.sheetBarcode} />
              <span className={styles.sheetTracking}>YLS-88214-TPA</span>
            </div>
            <motion.span
              className={styles.approved}
              initial={reduced ? false : { opacity: 0, scale: 1.6, rotate: -18 }}
              animate={{ opacity: 1, scale: 1, rotate: -8 }}
              transition={
                reduced
                  ? { duration: 0 }
                  : { type: 'spring', stiffness: 380, damping: 17, delay: 1.35 }
              }
            >
              Approved
            </motion.span>
          </div>

          <span className={styles.zoneFoot}>
            YELLOW ZONE SNAPPED TO COLS 9–12 · #FBD364
          </span>
        </motion.aside>
      </div>
    </section>
  );
}
