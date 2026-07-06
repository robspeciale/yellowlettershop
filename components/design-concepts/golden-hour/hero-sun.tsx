'use client';

/**
 * TEMPORARY — dev-only concept route ("golden-hour"), not shipping UI.
 *
 * SIGNATURE MOMENT (half 2): the hero's volumetric sun — layered CSS
 * radial/conic gradients that slowly breathe and rotate — leans gently
 * toward the pointer. A window-level, rAF-throttled pointermove handler
 * feeds motion springs that translate the gradient stack a few pixels.
 * Under prefers-reduced-motion: no listener, no lean, CSS animations off
 * (see gh-hero.module.css) — a fully static sunrise.
 */

import * as React from 'react';
import { motion, useMotionValue, useSpring } from 'motion/react';

import { useGhReducedMotion } from './use-reduced-motion';
import styles from './gh-hero.module.css';

const LEAN_X = 26;
const LEAN_Y = 16;

export function HeroSun() {
  const reduced = useGhReducedMotion();

  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const x = useSpring(rawX, { stiffness: 40, damping: 18, mass: 0.9 });
  const y = useSpring(rawY, { stiffness: 40, damping: 18, mass: 0.9 });

  React.useEffect(() => {
    if (reduced) {
      rawX.set(0);
      rawY.set(0);
      return;
    }

    let frame: number | null = null;
    let px = 0;
    let py = 0;

    const onMove = (event: PointerEvent) => {
      px = event.clientX;
      py = event.clientY;
      if (frame !== null) return;
      frame = window.requestAnimationFrame(() => {
        frame = null;
        const nx = px / window.innerWidth - 0.5;
        const ny = py / window.innerHeight - 0.5;
        rawX.set(nx * 2 * LEAN_X);
        rawY.set(ny * 2 * LEAN_Y);
      });
    };

    window.addEventListener('pointermove', onMove, { passive: true });
    return () => {
      window.removeEventListener('pointermove', onMove);
      if (frame !== null) window.cancelAnimationFrame(frame);
    };
  }, [reduced, rawX, rawY]);

  return (
    <div
      className={styles.sun}
      aria-hidden
      data-reduced={reduced ? 'true' : undefined}
    >
      <motion.div className={styles.sunLean} style={{ x, y }}>
        <div className={styles.sunHaze} />
        <div className={styles.sunRays} />
        <div className={styles.sunCore} />
      </motion.div>
      <div className={styles.sunGrain} />
      <div className={styles.sunFloor} />
    </div>
  );
}
