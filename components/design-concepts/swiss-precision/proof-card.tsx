'use client';

import * as React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import type { MergeRecord } from './sample-data';
import styles from './hero.module.css';

/**
 * TEMPORARY — dev-only concept route (round 2, "swiss-precision").
 * A letter proof that mirrors the record currently shown in the kinetic
 * headline — the merge preview made physical. Values crossfade on change.
 */

function Merged({ value, reduced }: { value: string; reduced: boolean }) {
  if (reduced) {
    return <mark className={styles.mark}>{value}</mark>;
  }
  return (
    <span className={styles.markSlot}>
      <AnimatePresence mode='popLayout' initial={false}>
        <motion.mark
          key={value}
          className={styles.mark}
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          transition={{ duration: 0.32, ease: 'easeOut' }}
        >
          {value}
        </motion.mark>
      </AnimatePresence>
    </span>
  );
}

export function ProofCard({
  record,
  reduced,
}: {
  record: MergeRecord;
  reduced: boolean;
}) {
  return (
    <figure className={styles.proof}>
      <div className={styles.proofHead}>
        <span>Proof — yellow letter no. 4</span>
        <span className={styles.proofOrder}>ORD-10496</span>
        <span className={styles.proofStamp} aria-hidden='true' />
      </div>

      <p className={styles.proofBody}>
        Dear <Merged value={record.firstName} reduced={reduced} />, my name is
        Rob and I&rsquo;d like to buy your house on{' '}
        <Merged value={record.street} reduced={reduced} /> in{' '}
        <Merged value={record.city} reduced={reduced} />. I&rsquo;m a local
        buyer, not an agent, and I can close on your timeline. Call or text me
        at (813) 555-0148 — even if just to talk it over.
      </p>
      <p className={styles.proofSign}>— Rob</p>

      <figcaption className={styles.proofFoot}>
        <span>4,812 records merged</span>
        <span>4,812 unique letters</span>
      </figcaption>
    </figure>
  );
}
