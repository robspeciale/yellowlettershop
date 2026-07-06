'use client';

/**
 * TEMPORARY — dev-only concept route ("golden-standard"), not shipping UI.
 * Scroll-into-view reveal wrapper: staggered rise + fade via motion's
 * whileInView, and a data-seen attribute CSS hooks use for draw-on
 * effects (sparklines, timeline fill, progress bars). Under reduced
 * motion it renders a plain, already-seen block — fully static.
 */

import * as React from 'react';
import { motion } from 'motion/react';

import { useGsReducedMotion } from './use-reduced-motion';

export interface RevealProps {
  children: React.ReactNode;
  className?: string;
  /** Stagger delay in seconds. */
  delay?: number;
}

export function Reveal({ children, className, delay = 0 }: RevealProps) {
  const reduced = useGsReducedMotion();
  const [seen, setSeen] = React.useState(false);

  if (reduced) {
    return (
      <div className={className} data-seen="true">
        {children}
      </div>
    );
  }

  return (
    <motion.div
      className={className}
      data-seen={seen ? 'true' : undefined}
      initial={{ opacity: 0, y: 22 }}
      whileInView={{ opacity: 1, y: 0 }}
      viewport={{ once: true, margin: '-60px 0px' }}
      transition={{ duration: 0.65, delay, ease: [0.22, 0.68, 0.36, 1] }}
      onViewportEnter={() => setSeen(true)}
    >
      {children}
    </motion.div>
  );
}
