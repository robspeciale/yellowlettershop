'use client';

import * as React from 'react';
import { motion } from 'motion/react';
import styles from './tape.module.css';
import { useReducedMotionSafe } from './use-reduced-motion-safe';

/**
 * TEMPORARY — dev-only concept route (round 4, "parcel-post").
 *
 * The primary CTA IS a strip of packing tape: torn ends, gloss sheen,
 * slight stick-down rotation. Press behavior is the signature micro:
 * the tape STRETCHES ~2% horizontally (like pulling against the roll)
 * then SNAPS back with a stiff spring on release. Hover runs a scan-
 * sweep light across the strip. Static (but fully styled) under
 * prefers-reduced-motion.
 */

interface TapeButtonProps {
  children: React.ReactNode;
  onClick?: () => void;
  href?: string;
  arrow?: boolean;
  className?: string;
}

const SNAP = { type: 'spring', stiffness: 700, damping: 16 } as const;

export function TapeButton({
  children,
  onClick,
  href,
  arrow = true,
  className,
}: TapeButtonProps) {
  const reduced = useReducedMotionSafe();

  const inner = (
    <>
      <span className={styles.tapeBtnSweep} aria-hidden='true' />
      <span className={styles.tapeBtnLabel}>
        {children}
        {arrow ? (
          <span className={styles.tapeBtnArrow} aria-hidden='true'>
            -&gt;
          </span>
        ) : null}
      </span>
    </>
  );

  const cls = className ? `${styles.tapeBtn} ${className}` : styles.tapeBtn;

  const motionProps = reduced
    ? {}
    : {
        whileHover: { rotate: 0, y: -2 },
        whileTap: { scaleX: 1.02, scaleY: 0.94, y: 1 },
        transition: SNAP,
      };

  if (href) {
    return (
      <motion.a href={href} className={cls} onClick={onClick} {...motionProps}>
        {inner}
      </motion.a>
    );
  }

  return (
    <motion.button type='button' className={cls} onClick={onClick} {...motionProps}>
      {inner}
    </motion.button>
  );
}
