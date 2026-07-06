'use client';

import * as React from 'react';
import { motion, useMotionValue, useSpring } from 'motion/react';
import { FlapWord, useFlapShuffle } from './flap';
import { useReducedMotionSafe } from './use-reduced-motion-safe';
import { GridLines } from './grid-lines';
import { MERGE_RECORDS } from './sample-data';
import tokens from './tokens.module.css';
import styles from './hero.module.css';

/**
 * TEMPORARY — dev-only concept route (round 3, "kinetic-post").
 *
 * Hero: poster type flush to the visible grid. The mail-merge headline's
 * tokens are yellow split-flap tiles that SHUFFLE through characters before
 * settling on each record (useFlapShuffle) — personalization rendered as
 * departure-board machinery. The primary CTA is magnetic (rAF-throttled
 * pointermove into spring motion values). Cycle pauses on hover and never
 * runs under prefers-reduced-motion.
 */

const CYCLE_MS = 3600;
const EASE = [0.65, 0, 0.15, 1] as const;
const ROW_LABELS = ['0318', '1042', '1877', '2609', '3455', '4290'] as const;

function MagneticArea({ children }: { children: React.ReactNode }) {
  const reduced = useReducedMotionSafe();
  const x = useMotionValue(0);
  const y = useMotionValue(0);
  const sx = useSpring(x, { stiffness: 340, damping: 26 });
  const sy = useSpring(y, { stiffness: 340, damping: 26 });
  const ref = React.useRef<HTMLDivElement>(null);
  const raf = React.useRef<number | null>(null);

  const onMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (reduced || raf.current != null) return;
    const { clientX, clientY } = e;
    raf.current = window.requestAnimationFrame(() => {
      raf.current = null;
      const el = ref.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      x.set(((clientX - r.left) / r.width - 0.5) * 14);
      y.set(((clientY - r.top) / r.height - 0.5) * 10);
    });
  };

  const onLeave = () => {
    x.set(0);
    y.set(0);
  };

  React.useEffect(
    () => () => {
      if (raf.current != null) window.cancelAnimationFrame(raf.current);
    },
    [],
  );

  return (
    <motion.div
      ref={ref}
      className={styles.magnet}
      style={{ x: sx, y: sy }}
      onPointerMove={onMove}
      onPointerLeave={onLeave}
    >
      {children}
    </motion.div>
  );
}

export function Hero() {
  const reduced = useReducedMotionSafe();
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
  const first = useFlapShuffle(record.firstName, reduced);
  const street = useFlapShuffle(record.street, reduced);
  const sentence = `Dear ${record.firstName}, I'd like to buy your house on ${record.street}.`;

  const enter = (delay: number) =>
    reduced
      ? {}
      : {
          initial: { opacity: 0, y: 26 },
          animate: { opacity: 1, y: 0 },
          transition: { duration: 0.6, ease: EASE, delay },
        };

  return (
    <section className={`${tokens.frame} ${styles.hero}`}>
      <GridLines />
      <div className={tokens.grid12}>
        <motion.div className={styles.kickerRow} {...enter(0)}>
          <span className={tokens.kicker}>
            <span className={tokens.square} />
            Personalization, dispatched
          </span>
          <span className={tokens.labelSoft}>Round 3 — Kinetic Post</span>
        </motion.div>

        <motion.div
          className={styles.mergeArea}
          onPointerEnter={() => setPaused(true)}
          onPointerLeave={() => setPaused(false)}
          {...enter(0.08)}
        >
          <h1 className={styles.headline} aria-label={sentence}>
            <span aria-hidden='true'>
              Dear{' '}
              <FlapWord value={first} reduced={reduced} variant='token' />
              , I&rsquo;d like to buy your house on{' '}
              <FlapWord value={street} reduced={reduced} variant='token' />
              .
            </span>
          </h1>
          <p className={styles.meta}>
            <span className={styles.metaCell}>
              Merge preview — row {ROW_LABELS[index % ROW_LABELS.length]} /
              4,812
            </span>
            <span className={styles.metaCell}>hillsborough-absentee.csv</span>
            <span className={styles.metaCell}>City: {record.city}</span>
            <span className={styles.metaHint}>
              {reduced ? 'motion reduced — static preview' : 'hover to pause'}
            </span>
          </p>
        </motion.div>

        <motion.div className={styles.copyCol} {...enter(0.16)}>
          <p className={styles.lede}>
            Yellow Letter Shop prints, personalizes, and mails a unique piece
            for every row of your list — letters and postcards,
            CASS-validated, tracked to the mailbox like departures on a
            board.
          </p>
          <div className={styles.ctaRow}>
            <MagneticArea>
              <button type='button' className={tokens.btnInk}>
                Start a campaign
              </button>
            </MagneticArea>
            <button type='button' className={tokens.btnGhost}>
              See pricing
            </button>
          </div>
        </motion.div>

        <motion.div className={styles.ticketCol} {...enter(0.24)}>
          <div className={styles.ticket} tabIndex={0}>
            <span className={styles.ticketHead}>
              Dispatch ticket · {ROW_LABELS[index % ROW_LABELS.length]}
            </span>
            <dl className={styles.ticketBody}>
              <dt>To</dt>
              <dd>{record.firstName}</dd>
              <dt>Street</dt>
              <dd>{record.street}</dd>
              <dt>City</dt>
              <dd>{record.city.toUpperCase()}</dd>
              <dt>Template</dt>
              <dd>YELLOW LETTER NO. 4</dd>
            </dl>
            <span className={styles.ticketBarcode} aria-hidden='true' />
            <span className={styles.ticketFoot}>
              IMb 00040-0912 · First-Class
            </span>
          </div>
        </motion.div>
      </div>
    </section>
  );
}
