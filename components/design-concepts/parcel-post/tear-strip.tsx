'use client';

import * as React from 'react';
import { motion } from 'motion/react';
import styles from './tear-strip.module.css';
import { useReducedMotionSafe } from './use-reduced-motion-safe';

/**
 * TEMPORARY — dev-only concept route (round 4, "parcel-post").
 *
 * SIGNATURE MOMENT part 2: the perforated TEAR STRIP. A yellow pull-tab
 * rides the seam between two kraft halves. On tear (CTA press, tab
 * click, or scrolling it into view) the tab rips across the full width,
 * kraft chips pop off in its wake, the halves separate along the
 * perforation, and the yellow tape line underneath is exposed — opening
 * the manifest below. Transforms/opacity only; pre-torn under reduced
 * motion.
 */

const TICKER =
  '>>> pull to open >>> manifest 2026-07 >>> dock 3 >>> pull to open >>> manifest 2026-07 >>> dock 3 >>> pull to open >>>';

const CHIPS = [0.18, 0.34, 0.52, 0.68, 0.84] as const;

interface TearStripProps {
  torn: boolean;
  onTear: () => void;
}

export function TearStrip({ torn, onTear }: TearStripProps) {
  const reduced = useReducedMotionSafe();
  const stripRef = React.useRef<HTMLDivElement>(null);
  const [travel, setTravel] = React.useState(920);

  React.useLayoutEffect(() => {
    const el = stripRef.current;
    if (!el) return;
    setTravel(Math.max(el.offsetWidth - 118, 200));
  }, [torn]);

  const open = torn || reduced;

  return (
    <div className={styles.wrap}>
      <div ref={stripRef} className={styles.strip}>
        <div
          className={`${styles.underTape} ${open ? styles.underTapeTorn : ''}`}
          aria-hidden='true'
        />

        <motion.div
          className={`${styles.half} ${styles.topHalf}`}
          aria-hidden='true'
          initial={false}
          animate={{ y: open ? -13 : 0, opacity: open ? 0.55 : 1 }}
          transition={
            reduced
              ? { duration: 0 }
              : { duration: 0.5, delay: torn ? 0.55 : 0, ease: 'easeOut' }
          }
        >
          <span className={styles.ticker}>{TICKER}</span>
        </motion.div>

        <motion.div
          className={`${styles.half} ${styles.bottomHalf}`}
          aria-hidden='true'
          initial={false}
          animate={{ y: open ? 13 : 0, opacity: open ? 0.55 : 1 }}
          transition={
            reduced
              ? { duration: 0 }
              : { duration: 0.5, delay: torn ? 0.62 : 0, ease: 'easeOut' }
          }
        >
          <span className={styles.ticker}>{TICKER}</span>
        </motion.div>

        {!reduced &&
          CHIPS.map((p, i) => (
            <motion.span
              key={i}
              className={styles.chip}
              style={{ left: `${p * 100}%` }}
              initial={false}
              animate={
                torn
                  ? {
                      opacity: [0, 1, 0],
                      y: [-2, -26 - i * 4, 6],
                      x: [0, 8 + i * 3],
                      rotate: [0, i % 2 === 0 ? 120 : -140],
                    }
                  : { opacity: 0, y: 0, x: 0, rotate: 0 }
              }
              transition={
                torn
                  ? { duration: 0.7, delay: 0.12 + p * 0.6, ease: 'easeOut' }
                  : { duration: 0 }
              }
            />
          ))}

        <motion.button
          type='button'
          className={styles.tab}
          onClick={onTear}
          disabled={open}
          initial={false}
          animate={{
            x: open ? travel : 0,
            rotate: open ? [0, -3, 1.5, 0] : 0,
          }}
          transition={
            reduced
              ? { duration: 0 }
              : open
                ? { duration: 0.85, ease: [0.55, 0, 0.35, 1] }
                : { duration: 0 }
          }
          whileHover={open || reduced ? undefined : { scale: 1.06, x: 4 }}
          whileTap={open || reduced ? undefined : { scale: 0.94 }}
          aria-label={open ? 'Manifest opened' : 'Tear open the manifest'}
        >
          <span>{open ? 'Opened' : 'Pull'}</span>
          <span className={styles.tabArrow} aria-hidden='true'>
            {'>>'}
          </span>
        </motion.button>
      </div>
    </div>
  );
}
