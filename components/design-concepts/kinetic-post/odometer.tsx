'use client';

import * as React from 'react';
import { motion, useInView, useReducedMotion } from 'motion/react';
import styles from './odometer.module.css';

/**
 * TEMPORARY — dev-only concept route (round 3, "kinetic-post").
 *
 * Odometer numerals: each digit is a 1em window over a vertical 0–9–0–9
 * strip. When the value scrolls into view every digit rolls one full
 * revolution and settles on its target (translateY only), staggered left
 * to right so the number "locks in" like a counter. Non-digits (commas,
 * %, .) render static. Renders the final value under reduced motion.
 */

const STRIP = Array.from({ length: 20 }, (_, i) => i % 10);
const EASE = [0.65, 0, 0.15, 1] as const;

export function Odometer({ value }: { value: string }) {
  const reduced = useReducedMotion() ?? false;
  const ref = React.useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: '-40px' });
  const chars = Array.from(value);
  let digitIdx = -1;

  return (
    <span ref={ref} className={styles.odo} role='text' aria-label={value}>
      <span aria-hidden='true' className={styles.track}>
        {chars.map((c, i) => {
          if (!/\d/.test(c)) {
            return (
              <span key={i} className={styles.sym}>
                {c}
              </span>
            );
          }
          digitIdx += 1;
          const d = Number(c);
          const settled = reduced || inView;
          const target = reduced ? d : d + 10;
          return (
            <span key={i} className={styles.win}>
              <motion.span
                className={styles.strip}
                initial={false}
                animate={{ y: settled ? `${-target}em` : '0em' }}
                transition={
                  reduced
                    ? { duration: 0 }
                    : { duration: 1.05 + digitIdx * 0.16, ease: EASE }
                }
              >
                {STRIP.map((n, j) => (
                  <span key={j} className={styles.cell}>
                    {n}
                  </span>
                ))}
              </motion.span>
            </span>
          );
        })}
      </span>
    </span>
  );
}
