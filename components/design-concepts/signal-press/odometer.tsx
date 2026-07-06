'use client';

// TEMPORARY — dev-only concept route (round 3, "signal-press").
// Odometer numerals: each digit is a 0–9 column clipped to one line-height;
// when the stat scrolls into view every column spring-rolls to its target
// digit, staggered left→right. Transform-only. Reduced motion renders the
// final value statically.

import * as React from 'react';
import { motion, useInView, useReducedMotion } from 'motion/react';
import styles from './odometer.module.css';

const DIGITS = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9'] as const;

function DigitColumn({
  digit,
  order,
  play,
}: {
  digit: number;
  order: number;
  play: boolean;
}) {
  return (
    <span className={styles.digit} aria-hidden='true'>
      <motion.span
        className={styles.reel}
        initial={{ y: '0em' }}
        animate={{ y: play ? `-${digit}em` : '0em' }}
        transition={{
          type: 'spring',
          stiffness: 90,
          damping: 16,
          mass: 0.9,
          delay: 0.08 * order,
        }}
      >
        {DIGITS.map((d) => (
          <span key={d} className={styles.cell}>
            {d}
          </span>
        ))}
      </motion.span>
    </span>
  );
}

export interface OdometerProps {
  /** Formatted value, e.g. "42,913" or "3.1". */
  value: string;
  suffix?: string;
  className?: string;
}

export function Odometer({ value, suffix, className }: OdometerProps) {
  const reduced = useReducedMotion() ?? false;
  const ref = React.useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: '-64px 0px' });
  const chars = React.useMemo(() => value.split(''), [value]);
  let digitOrder = 0;

  if (reduced) {
    return (
      <span className={`${styles.odometer} ${className ?? ''}`}>
        {value}
        {suffix ? <span className={styles.suffix}>{suffix}</span> : null}
      </span>
    );
  }

  return (
    <span
      ref={ref}
      className={`${styles.odometer} ${className ?? ''}`}
      aria-label={`${value}${suffix ?? ''}`}
    >
      {chars.map((char, i) => {
        if (/\d/.test(char)) {
          const order = digitOrder;
          digitOrder += 1;
          return (
            <DigitColumn
              key={`${char}-${i}`}
              digit={Number(char)}
              order={order}
              play={inView}
            />
          );
        }
        return (
          <span key={`${char}-${i}`} className={styles.sep} aria-hidden='true'>
            {char}
          </span>
        );
      })}
      {suffix ? <span className={styles.suffix}>{suffix}</span> : null}
    </span>
  );
}
