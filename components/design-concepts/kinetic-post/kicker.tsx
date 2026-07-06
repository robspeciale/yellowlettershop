'use client';

import * as React from 'react';
import { motion } from 'motion/react';
import { useReducedMotionSafe } from './use-reduced-motion-safe';
import tokens from './tokens.module.css';

/**
 * TEMPORARY — dev-only concept route (round 3, "kinetic-post").
 *
 * Kicker: a section eyebrow whose characters flap in (rotateX 90° → 0,
 * staggered left to right) the first time it scrolls into view — the same
 * mechanical voice as the dispatch board, at caps-label size. Reveal: the
 * shared entrance wrapper (translate + opacity, staggered by `delay`).
 * Both are static under prefers-reduced-motion.
 */

const EASE = [0.65, 0, 0.15, 1] as const;

export function Kicker({
  text,
  right,
}: {
  text: string;
  right?: string;
}) {
  const reduced = useReducedMotionSafe();
  const chars = Array.from(text);

  return (
    <div
      style={{
        display: 'flex',
        justifyContent: 'space-between',
        alignItems: 'baseline',
        gap: 16,
        flexWrap: 'wrap',
      }}
    >
      <span className={tokens.kicker} aria-label={text}>
        <motion.span
          className={tokens.square}
          initial={reduced ? false : { rotate: -90, opacity: 0 }}
          whileInView={{ rotate: 0, opacity: 1 }}
          viewport={{ once: true, margin: '-60px' }}
          transition={{ duration: 0.4, ease: EASE }}
        />
        <span aria-hidden='true' style={{ display: 'inline-flex' }}>
          {chars.map((c, i) => (
            <motion.span
              key={i}
              style={{
                display: 'inline-block',
                whiteSpace: 'pre',
                transformPerspective: 500,
                transformOrigin: 'bottom',
              }}
              initial={reduced ? false : { rotateX: 90, opacity: 0 }}
              whileInView={{ rotateX: 0, opacity: 1 }}
              viewport={{ once: true, margin: '-60px' }}
              transition={{
                duration: 0.32,
                ease: EASE,
                delay: reduced ? 0 : 0.04 * i,
              }}
            >
              {c}
            </motion.span>
          ))}
        </span>
      </span>
      {right ? <span className={tokens.labelSoft}>{right}</span> : null}
    </div>
  );
}

export function Reveal({
  children,
  delay = 0,
  y = 22,
  className,
}: {
  children: React.ReactNode;
  delay?: number;
  y?: number;
  className?: string;
}) {
  const reduced = useReducedMotionSafe();

  return (
    <motion.div
      className={className}
      initial={reduced ? false : { opacity: 0, y }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-70px' }}
      transition={{ duration: 0.55, ease: EASE, delay: reduced ? 0 : delay }}
    >
      {children}
    </motion.div>
  );
}
