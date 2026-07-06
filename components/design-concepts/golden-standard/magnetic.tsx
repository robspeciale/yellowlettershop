'use client';

/**
 * TEMPORARY — dev-only concept route ("golden-standard"), not shipping UI.
 * Magnetic wrapper: the wrapped element leans a few pixels toward the
 * cursor on motion springs while hovered, then snaps home on leave.
 * rAF-throttled; renders a plain wrapper under reduced motion.
 */

import * as React from 'react';
import { motion, useMotionValue, useSpring } from 'motion/react';

import { useGsReducedMotion } from './use-reduced-motion';

const PULL = 0.22;
const MAX_PULL = 8;

export interface MagneticProps {
  children: React.ReactNode;
  className?: string;
}

function clamp(v: number, limit: number): number {
  return Math.max(-limit, Math.min(limit, v));
}

export function Magnetic({ children, className }: MagneticProps) {
  const ref = React.useRef<HTMLDivElement | null>(null);
  const frame = React.useRef<number | null>(null);
  const point = React.useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const reduced = useGsReducedMotion();

  const rawX = useMotionValue(0);
  const rawY = useMotionValue(0);
  const x = useSpring(rawX, { stiffness: 260, damping: 18, mass: 0.5 });
  const y = useSpring(rawY, { stiffness: 260, damping: 18, mass: 0.5 });

  const onPointerMove = React.useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      point.current = { x: event.clientX, y: event.clientY };
      if (frame.current !== null) return;
      frame.current = window.requestAnimationFrame(() => {
        frame.current = null;
        const node = ref.current;
        if (!node) return;
        const rect = node.getBoundingClientRect();
        const dx = point.current.x - (rect.left + rect.width / 2);
        const dy = point.current.y - (rect.top + rect.height / 2);
        rawX.set(clamp(dx * PULL, MAX_PULL));
        rawY.set(clamp(dy * PULL, MAX_PULL));
      });
    },
    [rawX, rawY]
  );

  const onPointerLeave = React.useCallback(() => {
    rawX.set(0);
    rawY.set(0);
  }, [rawX, rawY]);

  React.useEffect(
    () => () => {
      if (frame.current !== null) window.cancelAnimationFrame(frame.current);
    },
    []
  );

  if (reduced) {
    return <div className={className}>{children}</div>;
  }

  return (
    <motion.div
      ref={ref}
      className={className}
      style={{ x, y, display: 'inline-flex' }}
      onPointerMove={onPointerMove}
      onPointerLeave={onPointerLeave}
    >
      {children}
    </motion.div>
  );
}
