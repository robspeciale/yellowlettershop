'use client';

/**
 * TEMPORARY — dev-only concept route (sunshine-pop).
 * TiltCard: tilts toward the cursor while its hard zero-blur shadow
 * shifts the opposite way, so the card reads as physically lifting off
 * the page. Pointer work is rAF-gated; transforms/box-shadow only;
 * fully static under prefers-reduced-motion.
 */

import * as React from 'react';
import {
  motion,
  useMotionTemplate,
  useMotionValue,
  useReducedMotion,
  useSpring,
  useTransform,
} from 'motion/react';
import { SHADOW } from './tokens';

interface TiltCardProps {
  children: React.ReactNode;
  className?: string;
  /** Max tilt in degrees toward the cursor. */
  maxTilt?: number;
  /** Rest shadow offset in px (hover shifts it opposite the cursor). */
  restShadow?: number;
  style?: React.CSSProperties;
}

export function TiltCard({ children, className, maxTilt = 5, restShadow = 7, style }: TiltCardProps) {
  const reduce = useReducedMotion();
  const ref = React.useRef<HTMLDivElement>(null);
  const raf = React.useRef<number | null>(null);

  // Normalized cursor position within the card: -1..1 on each axis.
  const px = useMotionValue(0);
  const py = useMotionValue(0);
  const sx = useSpring(px, { stiffness: 340, damping: 24, mass: 0.7 });
  const sy = useSpring(py, { stiffness: 340, damping: 24, mass: 0.7 });

  const rotateX = useTransform(sy, (v) => -v * maxTilt);
  const rotateY = useTransform(sx, (v) => v * maxTilt);
  const shadowX = useTransform(sx, (v) => restShadow - v * 6);
  const shadowY = useTransform(sy, (v) => restShadow - v * 6);
  const boxShadow = useMotionTemplate`${shadowX}px ${shadowY}px 0 0 var(--ink)`;

  React.useEffect(
    () => () => {
      if (raf.current !== null) cancelAnimationFrame(raf.current);
    },
    []
  );

  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    if (reduce || raf.current !== null) return;
    const { clientX, clientY } = e;
    raf.current = requestAnimationFrame(() => {
      raf.current = null;
      const el = ref.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      px.set(((clientX - r.left) / r.width) * 2 - 1);
      py.set(((clientY - r.top) / r.height) * 2 - 1);
    });
  };

  const leave = () => {
    px.set(0);
    py.set(0);
  };

  if (reduce) {
    return (
      <div className={className} style={{ boxShadow: SHADOW.cardRest, ...style }}>
        {children}
      </div>
    );
  }

  return (
    <motion.div
      ref={ref}
      className={className}
      style={{ boxShadow, rotateX, rotateY, transformPerspective: 750, ...style }}
      whileHover={{ scale: 1.015 }}
      transition={{ type: 'spring', stiffness: 400, damping: 26 }}
      onPointerMove={move}
      onPointerLeave={leave}
    >
      {children}
    </motion.div>
  );
}
