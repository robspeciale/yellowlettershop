/**
 * TEMPORARY — dev-only concept route ("golden-hour"), not shipping UI.
 * KPI stat-card row + the shared gold sparkline (pure SVG, SSR-safe —
 * gradient ids are passed in deterministically, no useId).
 */

import * as React from 'react';

import { STATS } from './sample-data';
import { SheenCard } from './sheen-card';
import styles from './gh-product.module.css';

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
        points={`0,${height} ${line} ${width},${height}`}
        fill={`url(#${id}-fill)`}
      />
      <polyline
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

export function StatRow() {
  return (
    <div className={styles.statRow}>
      {STATS.map((stat, index) => (
        <SheenCard key={stat.label} className={styles.statCard}>
          <p className={styles.statLabel}>{stat.label}</p>
          <div className={styles.statValueRow}>
            <span className={styles.statValue}>{stat.value}</span>
            <span className={styles.statDelta}>{stat.delta}</span>
          </div>
          <div className={styles.statFoot}>
            <span className={styles.statHint}>{stat.hint}</span>
            <Spark id={`gh-spark-${index}`} points={stat.spark} />
          </div>
        </SheenCard>
      ))}
    </div>
  );
}
