'use client';

/**
 * TEMPORARY — dev-only concept route ("golden-standard"), not shipping UI.
 *
 * SIGNATURE MOMENT: a glass card that tilts in 3D toward the cursor on
 * motion springs, with (a) a moving specular sheen, (b) parallax content
 * layers (children carrying layerMid/layerTop translateZ classes lift at
 * different depths inside the perspective), and (c) a 1px gilded border
 * that is ALWAYS faintly lit and brightens on the cursor side.
 *
 * Pointer work is rAF-throttled and writes transforms/CSS vars only.
 * Under prefers-reduced-motion: no listeners, no tilt — a flat, still
 * gilded card (structural gold survives).
 */

import * as React from 'react';
import { motion, useMotionValue, useSpring } from 'motion/react';

import { useGsReducedMotion } from './use-reduced-motion';
import styles from './gs-tilt.module.css';

export interface TiltCardProps {
  children: React.ReactNode;
  className?: string;
  /** Max tilt in degrees. Keep small for dense cards. */
  maxTilt?: number;
}

export function TiltCard({ children, className, maxTilt = 7 }: TiltCardProps) {
  const ref = React.useRef<HTMLDivElement | null>(null);
  const frame = React.useRef<number | null>(null);
  const point = React.useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const reduced = useGsReducedMotion();

  const rawRX = useMotionValue(0);
  const rawRY = useMotionValue(0);
  const rotateX = useSpring(rawRX, { stiffness: 170, damping: 20, mass: 0.7 });
  const rotateY = useSpring(rawRY, { stiffness: 170, damping: 20, mass: 0.7 });

  const handlePointerMove = React.useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      point.current = { x: event.clientX, y: event.clientY };
      if (frame.current !== null) return;
      frame.current = window.requestAnimationFrame(() => {
        frame.current = null;
        const node = ref.current;
        if (!node) return;
        const rect = node.getBoundingClientRect();
        const localX = point.current.x - rect.left;
        const localY = point.current.y - rect.top;
        const nx = localX / rect.width - 0.5;
        const ny = localY / rect.height - 0.5;
        rawRY.set(nx * 2 * maxTilt);
        rawRX.set(-ny * 2 * maxTilt);
        node.style.setProperty('--gs-mx', `${localX}px`);
        node.style.setProperty('--gs-my', `${localY}px`);
      });
    },
    [maxTilt, rawRX, rawRY]
  );

  const handlePointerLeave = React.useCallback(() => {
    rawRX.set(0);
    rawRY.set(0);
  }, [rawRX, rawRY]);

  React.useEffect(
    () => () => {
      if (frame.current !== null) window.cancelAnimationFrame(frame.current);
    },
    []
  );

  const rings = (
    <>
      <span aria-hidden className={styles.ringStatic} />
      <span aria-hidden className={styles.ringActive} />
      <span aria-hidden className={styles.sheen} />
    </>
  );

  if (reduced) {
    return (
      <div className={`${styles.frame} ${className ?? ''}`}>
        <div className={styles.card} data-reduced="true">
          {children}
          {rings}
        </div>
      </div>
    );
  }

  return (
    <div className={`${styles.frame} ${className ?? ''}`}>
      <motion.div
        ref={ref}
        className={styles.card}
        style={{ rotateX, rotateY, transformStyle: 'preserve-3d' }}
        onPointerMove={handlePointerMove}
        onPointerLeave={handlePointerLeave}
      >
        {children}
        {rings}
      </motion.div>
    </div>
  );
}

/** Depth-layer class names for parallax content inside a TiltCard. */
export const tiltLayers = {
  mid: styles.layerMid,
  top: styles.layerTop,
} as const;
