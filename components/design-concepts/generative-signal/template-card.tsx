'use client';

// TEMPORARY — new-ui-001 concept exploration ("generative-signal").
// Hover-parallax template card: a spring-smoothed 3D tilt (motion) tracking
// the cursor within the card bounds, plus a cursor-following radial "shine"
// applied imperatively via CSS custom properties (no re-render per
// pointermove — the shine is purely cosmetic and doesn't need React state).

import * as React from 'react';
import { motion, useMotionValue, useSpring, useTransform } from 'motion/react';
import type { TemplateItem } from './tokens';
import styles from '@/app/design-concepts/generative-signal/generative-signal-sections.module.css';

export interface TemplateCardProps {
  item: TemplateItem;
}

interface ThumbCSSVars extends React.CSSProperties {
  '--card-a': string;
  '--card-b': string;
}

const TILT_DEGREES = 10;

export function TemplateCard({ item }: TemplateCardProps) {
  const shineRef = React.useRef<HTMLDivElement>(null);

  const mouseX = useMotionValue(0.5);
  const mouseY = useMotionValue(0.5);
  const springX = useSpring(mouseX, { stiffness: 220, damping: 22, mass: 0.6 });
  const springY = useSpring(mouseY, { stiffness: 220, damping: 22, mass: 0.6 });

  const rotateX = useTransform(springY, [0, 1], [TILT_DEGREES, -TILT_DEGREES]);
  const rotateY = useTransform(springX, [0, 1], [-TILT_DEGREES, TILT_DEGREES]);

  const handlePointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    const x = (event.clientX - rect.left) / rect.width;
    const y = (event.clientY - rect.top) / rect.height;
    mouseX.set(x);
    mouseY.set(y);
    shineRef.current?.style.setProperty('--mx', `${x * 100}%`);
    shineRef.current?.style.setProperty('--my', `${y * 100}%`);
  };

  const handlePointerLeave = () => {
    mouseX.set(0.5);
    mouseY.set(0.5);
  };

  const thumbStyle: ThumbCSSVars = {
    '--card-a': item.gradient[0],
    '--card-b': item.gradient[1],
  };

  return (
    <div
      className={styles.card}
      onPointerMove={handlePointerMove}
      onPointerLeave={handlePointerLeave}
    >
      <motion.div
        className={styles.cardInner}
        style={{ rotateX, rotateY, transformPerspective: 800 }}
      >
        <div className={styles.cardThumb} style={thumbStyle}>
          <div ref={shineRef} className={styles.cardShine} />
        </div>
        <div className={styles.cardBody}>
          <span className={styles.cardTag}>{item.category}</span>
          <h3 className={styles.cardTitle}>{item.title}</h3>
        </div>
      </motion.div>
    </div>
  );
}
