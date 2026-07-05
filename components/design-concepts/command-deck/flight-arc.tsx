/**
 * Command Deck — a hub-to-destination flight path.
 *
 * Rendered as a dashed fat-line whose dash pattern is animated
 * (`dashOffset` marches every frame) to read as motion along the route —
 * cheaper and clearer than animating discrete "packet" meshes, and it
 * scales to a whole map full of routes without extra draw calls.
 */
'use client';

import * as React from 'react';
import { QuadraticBezierLine, type QuadraticBezierLineRef } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { STATUS_COLORS, type MailFlightRecord } from './mail-flight-data';

export interface FlightArcProps {
  record: MailFlightRecord;
  start: [number, number, number];
  end: [number, number, number];
  isSelected: boolean;
}

const STATUS_SPEED: Record<MailFlightRecord['status'], number> = {
  'in-transit': 0.6,
  processing: 0.12,
  delayed: 0.08,
  delivered: 0,
};

export function FlightArc({ record, start, end, isSelected }: FlightArcProps) {
  const lineRef = React.useRef<QuadraticBezierLineRef>(null);
  const speed = STATUS_SPEED[record.status];
  const color = STATUS_COLORS[record.status];

  const mid = React.useMemo<[number, number, number]>(() => {
    const dx = end[0] - start[0];
    const dz = end[2] - start[2];
    const dist = Math.hypot(dx, dz);
    return [(start[0] + end[0]) / 2, dist * 0.16, (start[2] + end[2]) / 2];
  }, [start, end]);

  useFrame((_, delta) => {
    const line = lineRef.current;
    if (!line || speed === 0) return;
    line.material.dashOffset -= delta * speed;
  });

  const isDelivered = record.status === 'delivered';

  return (
    <QuadraticBezierLine
      ref={lineRef}
      start={start}
      end={end}
      mid={mid}
      color={color}
      lineWidth={isSelected ? 2.4 : 1.1}
      dashed
      dashSize={0.16}
      gapSize={0.12}
      transparent
      opacity={isDelivered ? 0.2 : isSelected ? 1 : 0.55}
    />
  );
}
