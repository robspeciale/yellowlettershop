'use client';

import * as React from 'react';
import { useReducedMotion } from 'motion/react';
import { GridLines } from './grid-lines';
import { MergeHeadline } from './merge-headline';
import { ProofCard } from './proof-card';
import { MERGE_RECORDS } from './sample-data';
import tokens from './tokens.module.css';
import styles from './hero.module.css';

/**
 * TEMPORARY — dev-only concept route (round 2, "swiss-precision").
 *
 * Hero: enormous type flush to a visible 12-column grid. Owns the merge
 * cycle — one interval advances the record shown by both the kinetic
 * headline and the letter proof. Pauses while the pointer is over the
 * merge area; never cycles under prefers-reduced-motion.
 */

const CYCLE_MS = 2700;

export function Hero() {
  const reducedPref = useReducedMotion();
  const reduced = reducedPref ?? false;
  const [index, setIndex] = React.useState(0);
  const [paused, setPaused] = React.useState(false);

  React.useEffect(() => {
    if (reduced || paused) return;
    const id = window.setInterval(
      () => setIndex((i) => (i + 1) % MERGE_RECORDS.length),
      CYCLE_MS,
    );
    return () => window.clearInterval(id);
  }, [reduced, paused]);

  const record = MERGE_RECORDS[index] ?? MERGE_RECORDS[0]!;

  return (
    <section className={`${tokens.frame} ${styles.hero}`}>
      <GridLines />
      <div className={tokens.grid12}>
        <div className={styles.kickerRow}>
          <span className={tokens.kicker}>
            <span className={tokens.square} />
            Direct mail, personalized at scale
          </span>
          <span className={styles.kickerRight}>
            Round 2 — direction 01 / 04
          </span>
        </div>

        <div
          className={styles.mergeArea}
          onPointerEnter={() => setPaused(true)}
          onPointerLeave={() => setPaused(false)}
        >
          <MergeHeadline record={record} index={index} reduced={reduced} />
        </div>

        <div className={styles.copyCol}>
          <p className={styles.lede}>
            Yellow Letter Shop prints, personalizes, and mails a unique piece
            for every row of your list — letters and postcards,
            CASS-validated, tracked to the mailbox.
          </p>
          <div className={styles.ctaRow}>
            <button type='button' className={tokens.btnInk}>
              Start a campaign
            </button>
            <button type='button' className={tokens.btnMark}>
              See pricing
            </button>
          </div>
        </div>

        <div
          className={styles.proofCol}
          onPointerEnter={() => setPaused(true)}
          onPointerLeave={() => setPaused(false)}
        >
          <ProofCard record={record} reduced={reduced} />
        </div>
      </div>
    </section>
  );
}
