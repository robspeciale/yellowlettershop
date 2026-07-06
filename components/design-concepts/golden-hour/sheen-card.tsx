'use client';

/**
 * TEMPORARY — dev-only concept route ("golden-hour"), not shipping UI.
 *
 * SIGNATURE MOMENT (half 1): every card catches a moving pool of golden
 * light that follows the pointer. Implemented with two CSS custom props
 * (--gh-mx / --gh-my) updated from an rAF-throttled pointermove handler;
 * a radial-gradient glow layer + a masked "gilded edge" ring layer read
 * them. Under prefers-reduced-motion no listener attaches and the card
 * renders a fixed gilt top edge instead — fully static.
 */

import * as React from 'react';

import { useGhReducedMotion } from './use-reduced-motion';
import styles from './gh-tokens.module.css';

export interface SheenCardProps {
  children: React.ReactNode;
  className?: string;
}

export function SheenCard({ children, className }: SheenCardProps) {
  const ref = React.useRef<HTMLDivElement | null>(null);
  const frame = React.useRef<number | null>(null);
  const point = React.useRef<{ x: number; y: number }>({ x: 0, y: 0 });
  const reduced = useGhReducedMotion();

  const handlePointerMove = React.useCallback(
    (event: React.PointerEvent<HTMLDivElement>) => {
      const el = ref.current;
      if (!el) return;
      const rect = el.getBoundingClientRect();
      point.current = {
        x: event.clientX - rect.left,
        y: event.clientY - rect.top,
      };
      if (frame.current !== null) return;
      frame.current = window.requestAnimationFrame(() => {
        frame.current = null;
        const node = ref.current;
        if (!node) return;
        node.style.setProperty('--gh-mx', `${point.current.x}px`);
        node.style.setProperty('--gh-my', `${point.current.y}px`);
      });
    },
    []
  );

  React.useEffect(
    () => () => {
      if (frame.current !== null) window.cancelAnimationFrame(frame.current);
    },
    []
  );

  return (
    <div
      ref={ref}
      className={`${styles.card} ${styles.sheen} ${className ?? ''}`}
      data-reduced={reduced ? 'true' : undefined}
      onPointerMove={reduced ? undefined : handlePointerMove}
    >
      {children}
      <span aria-hidden className={styles.sheenGlow} />
      <span aria-hidden className={styles.sheenEdge} />
    </div>
  );
}
