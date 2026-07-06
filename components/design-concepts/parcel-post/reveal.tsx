'use client';

import * as React from 'react';
import { motion } from 'motion/react';
import { useReducedMotionSafe } from './use-reduced-motion-safe';

/**
 * TEMPORARY — dev-only concept route (round 4, "parcel-post").
 *
 * Scroll-into-view entrance choreography: children rise and settle like
 * cartons set down on the dock — translateY + tiny rotation correction,
 * staggered by `order`. Transform/opacity only; renders static under
 * prefers-reduced-motion.
 */

interface RevealProps {
  children: React.ReactNode;
  /** Stagger slot within the parent section. */
  order?: number;
  /** Initial skew of the "set-down": small alternating rotation. */
  tilt?: number;
  className?: string;
  as?: 'div' | 'section' | 'li' | 'article';
}

const EASE = [0.22, 1, 0.36, 1] as const;

export function Reveal({
  children,
  order = 0,
  tilt = 0,
  className,
  as = 'div',
}: RevealProps) {
  const reduced = useReducedMotionSafe();
  const Tag = motion[as];

  if (reduced) {
    const Static = as;
    return <Static className={className}>{children}</Static>;
  }

  return (
    <Tag
      className={className}
      initial={{ opacity: 0, y: 34, rotate: tilt }}
      whileInView={{ opacity: 1, y: 0, rotate: 0 }}
      viewport={{ once: true, margin: '-60px' }}
      transition={{ duration: 0.65, delay: order * 0.09, ease: EASE }}
    >
      {children}
    </Tag>
  );
}
