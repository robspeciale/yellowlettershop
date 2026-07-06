'use client';

// TEMPORARY — dev-only concept route (round 3, "signal-press").
// Magnetic wrapper: the child leans toward the cursor while it is inside
// the wrapper's radius and springs back to rest on leave. pointermove work
// is rAF-throttled (latest event coords stored, one measurement per frame)
// and drives motion values only — zero React re-renders per move.

import * as React from 'react';
import { motion, useMotionValue, useReducedMotion, useSpring } from 'motion/react';

export interface MagneticProps {
  children: React.ReactNode;
  /** Max translation in px at the wrapper edge. */
  strength?: number;
  className?: string;
}

export function Magnetic({ children, strength = 12, className }: MagneticProps) {
  const reduced = useReducedMotion() ?? false;
  const ref = React.useRef<HTMLDivElement>(null);
  const frame = React.useRef<number | null>(null);
  const last = React.useRef({ x: 0, y: 0 });

  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const x = useSpring(mx, { stiffness: 320, damping: 22, mass: 0.6 });
  const y = useSpring(my, { stiffness: 320, damping: 22, mass: 0.6 });

  React.useEffect(() => {
    return () => {
      if (frame.current !== null) window.cancelAnimationFrame(frame.current);
    };
  }, []);

  const handleMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (reduced) return;
    last.current = { x: event.clientX, y: event.clientY };
    if (frame.current !== null) return;
    frame.current = window.requestAnimationFrame(() => {
      frame.current = null;
      const el = ref.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      const relX = (last.current.x - (rect.left + rect.width / 2)) / (rect.width / 2);
      const relY = (last.current.y - (rect.top + rect.height / 2)) / (rect.height / 2);
      mx.set(Math.max(-1, Math.min(1, relX)) * strength);
      my.set(Math.max(-1, Math.min(1, relY)) * strength);
    });
  };

  const handleLeave = () => {
    mx.set(0);
    my.set(0);
  };

  return (
    <motion.div
      ref={ref}
      className={className}
      style={{ x, y, display: 'inline-block' }}
      onPointerMove={handleMove}
      onPointerLeave={handleLeave}
    >
      {children}
    </motion.div>
  );
}
