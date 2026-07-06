'use client';

/**
 * TEMPORARY — dev-only concept route ("golden-standard"), not shipping UI.
 * KPI count-up: rolls from 0 to the target with an ease-out rAF loop when
 * the numeral scrolls into view, then lands with a gold tick pop and a
 * brief gold flash on the value. Under reduced motion the final value and
 * tick render immediately — static but still gold.
 */

import * as React from 'react';
import { useInView } from 'motion/react';

import { useGsReducedMotion } from './use-reduced-motion';
import styles from './gs-product.module.css';

export interface CountUpProps {
  value: number;
  decimals?: number;
  prefix?: string;
  suffix?: string;
  durationMs?: number;
  className?: string;
}

function formatValue(value: number, decimals: number): string {
  return value.toLocaleString('en-US', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals,
  });
}

export function CountUp({
  value,
  decimals = 0,
  prefix = '',
  suffix = '',
  durationMs = 1300,
  className,
}: CountUpProps) {
  const ref = React.useRef<HTMLSpanElement | null>(null);
  const reduced = useGsReducedMotion();
  const inView = useInView(ref, { once: true, margin: '-40px 0px' });
  const [display, setDisplay] = React.useState(0);
  const [landed, setLanded] = React.useState(false);

  React.useEffect(() => {
    if (reduced) {
      setDisplay(value);
      setLanded(true);
      return;
    }
    if (!inView) return;

    let frame: number;
    const start = performance.now();

    const step = (now: number) => {
      const t = Math.min((now - start) / durationMs, 1);
      const eased = 1 - Math.pow(1 - t, 3);
      setDisplay(value * eased);
      if (t < 1) {
        frame = window.requestAnimationFrame(step);
      } else {
        setDisplay(value);
        setLanded(true);
      }
    };

    frame = window.requestAnimationFrame(step);
    return () => window.cancelAnimationFrame(frame);
  }, [inView, reduced, value, durationMs]);

  return (
    <>
      <span
        ref={ref}
        className={`${className ?? ''} ${landed && !reduced ? styles.statFlash : ''}`}
      >
        {prefix}
        {formatValue(display, decimals)}
        {suffix}
      </span>
      <span
        aria-hidden
        className={landed ? styles.statTickOn : styles.statTick}
      >
        <svg width="9" height="9" viewBox="0 0 10 10" fill="none">
          <path
            d="M1.5 5.2 4 7.6 8.5 2.4"
            stroke="currentColor"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </span>
    </>
  );
}
