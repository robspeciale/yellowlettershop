'use client';

import * as React from 'react';
import { AnimatePresence, motion } from 'motion/react';
import type { MergeRecord } from './sample-data';
import styles from './merge.module.css';

/**
 * TEMPORARY — dev-only concept route (round 2, "swiss-precision").
 *
 * The signature moment: a template sentence whose {FirstName} / {Street} /
 * {City} tokens visibly cycle real sample-list values with a typographic
 * slide-and-settle (spring). Each substitution flashes a full-height
 * logo-yellow highlight that settles into a hairline underline. Cycling is
 * owned by the hero (paused on hover, never runs under
 * prefers-reduced-motion) — this component only renders the current record.
 */

const SPRING = {
  type: 'spring',
  stiffness: 560,
  damping: 46,
  mass: 0.9,
} as const;

const ROW_LABELS = ['0318', '1042', '1877', '2609', '3455', '4290'] as const;

function Token({ value, reduced }: { value: string; reduced: boolean }) {
  if (reduced) {
    return (
      <span className={styles.token}>
        <span className={styles.hlStatic} aria-hidden='true' />
        <span className={styles.value}>{value}</span>
      </span>
    );
  }
  return (
    <span className={styles.token}>
      <motion.span
        key={`hl-${value}`}
        aria-hidden='true'
        className={styles.hl}
        initial={{ height: '100%' }}
        animate={{ height: '0.13em' }}
        transition={{ duration: 0.65, delay: 0.3, ease: [0.65, 0, 0.15, 1] }}
      />
      <span className={styles.clip}>
        <AnimatePresence mode='popLayout' initial={false}>
          <motion.span
            key={value}
            className={styles.value}
            initial={{ y: '112%' }}
            animate={{ y: '0%' }}
            exit={{ y: '-112%' }}
            transition={SPRING}
          >
            {value}
          </motion.span>
        </AnimatePresence>
      </span>
    </span>
  );
}

export interface MergeHeadlineProps {
  record: MergeRecord;
  index: number;
  reduced: boolean;
}

export function MergeHeadline({ record, index, reduced }: MergeHeadlineProps) {
  const sentence = `Dear ${record.firstName}, I'd like to buy your house on ${record.street}.`;

  return (
    <div className={styles.block}>
      <h1 className={styles.headline} aria-label={sentence}>
        <span aria-hidden='true'>
          <span className={styles.still}>Dear </span>
          <span className={styles.group}>
            <Token value={record.firstName} reduced={reduced} />
            <span>,</span>
          </span>
          <span className={styles.still}> I&rsquo;d like to buy your house on </span>
          <span className={styles.group}>
            <Token value={record.street} reduced={reduced} />
            <span>.</span>
          </span>
        </span>
      </h1>

      <p className={styles.meta}>
        <span className={styles.metaCell}>
          Merge preview — row {ROW_LABELS[index % ROW_LABELS.length]} / 4,812
        </span>
        <span className={styles.metaCell}>hillsborough-absentee.csv</span>
        <span className={styles.metaCell}>
          City:&nbsp;
          <Token value={record.city} reduced={reduced} />
        </span>
        <span className={styles.metaHint}>
          {reduced ? 'motion reduced — static preview' : 'hover to pause'}
        </span>
      </p>
    </div>
  );
}
