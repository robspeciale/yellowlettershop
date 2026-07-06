'use client';

// TEMPORARY — dev-only concept route (round 3, "signal-press").
// SIGNATURE MOMENT: the headline words sit on logo-yellow bars that PRINT
// sequentially — each bar stamps down with a spring overshoot while a brief
// ink-spread flashes around it and the ink settles from a blur. Clicking
// (or Enter/Space on) the headline re-inks and re-runs the print. Under
// reduced motion the composition renders fully static.

import * as React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import styles from './press-headline.module.css';

const WORDS = ['Pressed.', 'Personal.', 'Posted.'] as const;
const STEP = 0.3;

const STAMP_SPRING = {
  type: 'spring',
  stiffness: 520,
  damping: 24,
  mass: 0.9,
} as const;

function PrintedWord({ word, index }: { word: string; index: number }) {
  const lineClass = [styles.line0, styles.line1, styles.line2][index] ?? '';
  return (
    <span className={`${styles.line} ${lineClass}`}>
      <motion.span
        className={styles.bar}
        initial={{ opacity: 0, y: -26, scale: 1.12, rotate: -1.4 }}
        animate={{ opacity: 1, y: 0, scale: 1, rotate: 0 }}
        transition={{ ...STAMP_SPRING, delay: index * STEP }}
      >
        <motion.span
          className={styles.inkSpread}
          aria-hidden='true'
          initial={{ opacity: 0, scale: 1 }}
          animate={{ opacity: [0, 0.5, 0], scale: [1, 1.07, 1.09] }}
          transition={{ delay: index * STEP + 0.16, duration: 0.55, ease: 'easeOut' }}
        />
        <motion.span
          className={styles.word}
          initial={{ opacity: 0, filter: 'blur(7px)' }}
          animate={{ opacity: 1, filter: 'blur(0px)' }}
          transition={{ delay: index * STEP + 0.08, duration: 0.32, ease: 'easeOut' }}
        >
          {word}
        </motion.span>
      </motion.span>
    </span>
  );
}

export function PressHeadline() {
  const reduced = useReducedMotion() ?? false;
  const [run, setRun] = React.useState(0);

  const replay = React.useCallback(() => {
    if (!reduced) setRun((r) => r + 1);
  }, [reduced]);

  const onKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key === 'Enter' || event.key === ' ') {
      event.preventDefault();
      replay();
    }
  };

  return (
    <div
      className={styles.block}
      role='button'
      tabIndex={0}
      aria-label='Pressed. Personal. Posted. — activate to re-run the print animation'
      onClick={replay}
      onKeyDown={onKeyDown}
      data-static={reduced || undefined}
    >
      <h1 className={styles.headline} aria-hidden='true'>
        {reduced ? (
          WORDS.map((word, i) => (
            <span
              key={word}
              className={`${styles.line} ${[styles.line0, styles.line1, styles.line2][i] ?? ''}`}
            >
              <span className={styles.bar}>
                <span className={styles.word}>{word}</span>
              </span>
            </span>
          ))
        ) : (
          <React.Fragment key={run}>
            {WORDS.map((word, i) => (
              <PrintedWord key={word} word={word} index={i} />
            ))}
          </React.Fragment>
        )}
      </h1>
      <span className={styles.hint}>
        {reduced ? 'MOTION REDUCED — STATIC PROOF' : 'CLICK HEADLINE TO RE-RUN THE PRESS'}
      </span>
    </div>
  );
}
