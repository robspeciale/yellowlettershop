'use client';

/**
 * TEMPORARY — dev-only concept route (sunshine-pop).
 * CountUp: KPI numerals roll up from zero when they scroll into view.
 * Jumps straight to the final value under prefers-reduced-motion.
 */

import * as React from 'react';
import { animate, useInView, useReducedMotion } from 'motion/react';

interface CountUpProps {
  value: number;
  decimals?: number;
  suffix?: string;
  duration?: number;
  className?: string;
}

export function CountUp({ value, decimals = 0, suffix = '', duration = 1.3, className }: CountUpProps) {
  const reduce = useReducedMotion();
  const ref = React.useRef<HTMLSpanElement>(null);
  const inView = useInView(ref, { once: true, margin: '-60px' });

  const format = React.useCallback(
    (v: number) =>
      v.toLocaleString('en-US', {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      }) + suffix,
    [decimals, suffix]
  );

  const [text, setText] = React.useState(() => format(0));

  React.useEffect(() => {
    if (!inView) return;
    if (reduce) {
      setText(format(value));
      return;
    }
    const controls = animate(0, value, {
      duration,
      ease: [0.16, 1, 0.3, 1],
      onUpdate: (v) => setText(format(v)),
    });
    return () => controls.stop();
  }, [inView, reduce, value, duration, format]);

  return (
    <span ref={ref} className={className}>
      {text}
    </span>
  );
}
