'use client';

import * as React from 'react';
import { motion, useInView } from 'motion/react';
import tokens from './tokens.module.css';
import tape from './tape.module.css';
import styles from './manifest.module.css';
import { TearStrip } from './tear-strip';
import { WeightDials } from './weight-dials';
import { ShipmentLabels } from './shipment-labels';
import { TrackingTable } from './tracking-table';
import { useReducedMotionSafe } from './use-reduced-motion-safe';

/**
 * TEMPORARY — dev-only concept route (round 4, "parcel-post").
 *
 * The product-proof strip, sealed behind the tear strip. Tearing (hero
 * CTA `pp-tear` event, tab click, or the strip scrolling into view)
 * unzips the perforation and the manifest cascades in: weight dials →
 * shipment labels → the live tracking table. Reduced motion renders
 * everything open and static.
 */

const EASE = [0.22, 1, 0.36, 1] as const;

const blockVariants = {
  sealed: { opacity: 0, y: 42 },
  open: (i: number) => ({
    opacity: 1,
    y: 0,
    transition: { duration: 0.6, delay: 0.5 + i * 0.16, ease: EASE },
  }),
};

export function Manifest() {
  const reduced = useReducedMotionSafe();
  const [torn, setTorn] = React.useState(false);
  const stripZone = React.useRef<HTMLDivElement>(null);
  const stripInView = useInView(stripZone, { once: true, margin: '-25% 0px' });

  React.useEffect(() => {
    const onTear = () => setTorn(true);
    window.addEventListener('pp-tear', onTear);
    return () => window.removeEventListener('pp-tear', onTear);
  }, []);

  React.useEffect(() => {
    if (!stripInView) return;
    const t = window.setTimeout(() => setTorn(true), 500);
    return () => window.clearTimeout(t);
  }, [stripInView]);

  const open = torn || reduced;

  return (
    <section id='manifest' className={styles.section}>
      <div className={tokens.frame}>
        <header className={styles.header}>
          <span className={styles.headerTape} aria-hidden='true'>
            <span className={tape.tape} style={{ position: 'absolute', inset: 0 }} />
          </span>
          <span className={tokens.kicker}>
            <span className={tokens.kickerBox} aria-hidden='true' />
            Product proof — live shipment data
          </span>
          <div className={styles.titleRow}>
            <h2 className={styles.title}>The manifest</h2>
            <span className={styles.titleMeta}>Sheet 2026-07 · Dock 3 · 9 campaigns</span>
          </div>
          <p className={styles.lede}>
            Every campaign leaves as a manifested USPS shipment — CASS-validated,
            IMb-tracked, weighed at the dock. Pull the strip to open this week&apos;s sheet.
          </p>
        </header>

        <div ref={stripZone}>
          <TearStrip torn={torn} onTear={() => setTorn(true)} />
        </div>

        <motion.div
          className={styles.blocks}
          initial={false}
          animate={open ? 'open' : 'sealed'}
        >
          <motion.div variants={reduced ? undefined : blockVariants} custom={0}>
            <div className={styles.blockKicker}>
              <span className={tokens.kicker}>Dock scales — this week</span>
              <span className={styles.blockRule} aria-hidden='true' />
            </div>
            <WeightDials active={open} />
          </motion.div>

          <motion.div variants={reduced ? undefined : blockVariants} custom={1}>
            <div className={styles.blockKicker}>
              <span className={tokens.kicker}>Featured shipments</span>
              <span className={styles.blockRule} aria-hidden='true' />
            </div>
            <ShipmentLabels />
          </motion.div>

          <motion.div variants={reduced ? undefined : blockVariants} custom={2}>
            <div className={styles.blockKicker}>
              <span className={tokens.kicker}>USPS tracking — all campaigns</span>
              <span className={styles.blockRule} aria-hidden='true' />
            </div>
            <TrackingTable />
          </motion.div>
        </motion.div>
      </div>
    </section>
  );
}
