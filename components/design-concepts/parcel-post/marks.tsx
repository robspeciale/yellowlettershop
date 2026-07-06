'use client';

import * as React from 'react';
import { motion } from 'motion/react';
import styles from './marks.module.css';
import { useReducedMotionSafe } from './use-reduced-motion-safe';

/**
 * TEMPORARY — dev-only concept route (round 4, "parcel-post").
 * Handling marks. ThisSideUp ships upside-down (a dock mishap) and SPINS
 * ITSELF CORRECT when clicked — springy 180° rotate with overshoot; click
 * again to flip it back. Barcode renders deterministic CSS bars from the
 * code string and hosts the scan-sweep light on hover.
 */

export function ThisSideUp({ startFlipped = true }: { startFlipped?: boolean }) {
  const reduced = useReducedMotionSafe();
  const [flipped, setFlipped] = React.useState(startFlipped);

  return (
    <motion.button
      type='button'
      className={styles.sideUp}
      onClick={() => setFlipped((f) => !f)}
      animate={{ rotate: flipped && !reduced ? 180 : 0 }}
      initial={false}
      transition={
        reduced
          ? { duration: 0 }
          : { type: 'spring', stiffness: 180, damping: 11 }
      }
      whileHover={reduced ? undefined : { scale: 1.05 }}
      aria-pressed={!flipped}
      aria-label='This side up mark — click to set upright'
    >
      <span className={styles.sideUpArrows} aria-hidden='true'>
        <span>↑</span>
        <span>↑</span>
      </span>
      <span className={styles.sideUpText}>This side up</span>
      <span className={styles.sideUpHint}>
        {flipped ? 'click to correct' : 'corrected'}
      </span>
    </motion.button>
  );
}

export function FragileStamp() {
  return (
    <span className={styles.fragile}>
      <span className={styles.fragileWord}>Fragile</span>
      <span className={styles.fragileSub}>Handle with response rates</span>
    </span>
  );
}

/** Deterministic bar widths from the code string — looks like Code-128. */
function barsFor(code: string): number[] {
  const widths: number[] = [];
  let seed = 0;
  for (const ch of code) seed = (seed * 31 + ch.charCodeAt(0)) % 9973;
  for (let i = 0; i < 42; i += 1) {
    seed = (seed * 1103515245 + 12345) % 2147483648;
    widths.push(1 + (seed % 4));
  }
  return widths;
}

interface BarcodeProps {
  code: string;
  height?: number;
  showCode?: boolean;
  className?: string;
}

export function Barcode({ code, height = 38, showCode = true, className }: BarcodeProps) {
  const widths = React.useMemo(() => barsFor(code), [code]);
  return (
    <span className={className}>
      <span className={styles.barcode} style={{ height }} aria-hidden='true'>
        <span className={styles.bars}>
          {widths.map((w, i) => (
            <React.Fragment key={i}>
              <span className={styles.bar} style={{ width: w }} />
              <span className={styles.gap} style={{ width: 1 + ((w + i) % 3) }} />
            </React.Fragment>
          ))}
        </span>
        <span className={styles.sweep} />
      </span>
      {showCode ? <span className={styles.barcodeCode}>{code}</span> : null}
    </span>
  );
}
