/**
 * TEMPORARY — dev-only concept route ("golden-standard"), not shipping UI.
 * Gold sparkline (pure SVG, SSR-safe — deterministic gradient ids). The
 * stroke draws itself when an ancestor Reveal sets data-seen; the fill
 * fades in after. Static (fully drawn) under reduced motion via CSS.
 */

import * as React from 'react';

import styles from './gs-product.module.css';

export interface SparkProps {
  id: string;
  points: readonly number[];
  width?: number;
  height?: number;
}

export function Spark({ id, points, width = 92, height = 30 }: SparkProps) {
  const max = Math.max(...points);
  const min = Math.min(...points);
  const range = max - min || 1;
  const step = width / (points.length - 1);
  const line = points
    .map((p, i) => {
      const x = (i * step).toFixed(1);
      const y = (height - 3 - ((p - min) / range) * (height - 7)).toFixed(1);
      return `${x},${y}`;
    })
    .join(' ');

  return (
    <svg
      className={styles.spark}
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      aria-hidden
    >
      <defs>
        <linearGradient id={`${id}-stroke`} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#e0b431" stopOpacity="0.35" />
          <stop offset="1" stopColor="#eab308" />
        </linearGradient>
        <linearGradient id={`${id}-fill`} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#fbd364" stopOpacity="0.4" />
          <stop offset="1" stopColor="#fbd364" stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon
        className={styles.sparkFill}
        points={`0,${height} ${line} ${width},${height}`}
        fill={`url(#${id}-fill)`}
      />
      <polyline
        className={styles.sparkLine}
        points={line}
        fill="none"
        stroke={`url(#${id}-stroke)`}
        strokeWidth="2"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}
