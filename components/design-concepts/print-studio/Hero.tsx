'use client';

import * as React from 'react';
import { motion } from 'motion/react';
import tokens from './print-studio-tokens.module.css';
import styles from './print-studio.module.css';

const HEADLINE_LINES = ['Every letter,', 'set like it matters.'];

const lineVariants = {
  hidden: { y: '110%', opacity: 0 },
  shown: (i: number) => ({
    y: '0%',
    opacity: 1,
    transition: { delay: 0.12 * i, duration: 0.72, ease: [0.16, 1, 0.3, 1] as const },
  }),
};

const fadeUp = {
  hidden: { y: 14, opacity: 0 },
  shown: (delay: number) => ({
    y: 0,
    opacity: 1,
    transition: { delay, duration: 0.6, ease: [0.16, 1, 0.3, 1] as const },
  }),
};

/**
 * Hero — the one orchestrated page-load moment this direction allows
 * itself. Each headline line is masked and rises into place like a
 * letterpress platen coming down, staggered ~120ms apart; everything below
 * it (lede, CTAs, meta line) settles in shortly after. No looping motion,
 * no parallax — a single considered reveal, then stillness.
 */
export function Hero() {
  return (
    <header className={styles.hero}>
      <div className={styles.foldLine} aria-hidden />

      <span className={tokens.eyebrow}>Yellow Letter Shop — Print Studio</span>

      <h1 className={`${tokens.h1} ${styles.heroTitle}`}>
        {HEADLINE_LINES.map((line, i) => (
          <span className={styles.heroTitleMask} key={line}>
            <motion.span
              className={styles.heroTitleLine}
              custom={i}
              initial="hidden"
              animate="shown"
              variants={lineVariants}
            >
              {line}
            </motion.span>
          </span>
        ))}
      </h1>

      <motion.p
        className={`${tokens.bodyLg} ${styles.heroLede}`}
        initial="hidden"
        animate="shown"
        custom={0.32}
        variants={fadeUp}
      >
        A concept direction built on the physical craft of direct mail —
        paper stock, letterpress impression, ink weight — rendered with the
        restraint of a stationery atelier, not a scrapbook.
      </motion.p>

      <motion.div
        className={styles.heroActions}
        initial="hidden"
        animate="shown"
        custom={0.42}
        variants={fadeUp}
      >
        <button type="button" className={`${tokens.btn} ${tokens.btnPrimary}`}>
          Start a mail piece
        </button>
        <button type="button" className={`${tokens.btn} ${tokens.btnSecondary}`}>
          View the type system
        </button>
      </motion.div>

      <motion.div
        className={`${tokens.mono} ${styles.heroMeta}`}
        initial="hidden"
        animate="shown"
        custom={0.5}
        variants={fadeUp}
      >
        <span>Plate 01 / 03</span>
        <span>Fraunces · Work Sans · IBM Plex Mono</span>
        <span>Est. proof time — 0.4s</span>
      </motion.div>
    </header>
  );
}
