'use client';

/**
 * TEMPORARY — dev-only concept route (sunshine-pop).
 * Sticker system: perforated postage stamps (with hover corner-peel),
 * starburst stickers, and FlingSticker — drag with real inertia; the
 * sticker rotates with its horizontal travel and snaps home on release.
 */

import * as React from 'react';
import { motion, useMotionValue, useReducedMotion, useTransform } from 'motion/react';
import kit from './kit.module.css';

/* ---------- Stamp: postage-stamp badge, optional corner peel on hover ---------- */

interface StampProps {
  title: string;
  sub?: string;
  glyph?: string;
  fill: string;
  rotate?: number;
  peel?: boolean;
}

export function Stamp({ title, sub, glyph, fill, rotate = 0, peel = false }: StampProps) {
  return (
    <div className={kit.stamp} style={{ transform: `rotate(${rotate}deg)` }}>
      <div className={kit.stampBody}>
        <div className={kit.stampInner} style={{ background: fill }}>
          {glyph ? (
            <span className={kit.stampGlyph} aria-hidden='true'>
              {glyph}
            </span>
          ) : null}
          <span className={kit.stampTitle}>{title}</span>
          {sub ? <span className={kit.stampSub}>{sub}</span> : null}
        </div>
        {peel ? <span className={kit.peelCorner} aria-hidden='true' /> : null}
      </div>
    </div>
  );
}

/* ---------- Burst: starburst sticker ---------- */

interface BurstProps {
  text: string;
  sub?: string;
  fill: string;
  textColor?: string;
  size?: number;
  rotate?: number;
}

export function Burst({ text, sub, fill, textColor = 'var(--ink)', size = 128, rotate = 0 }: BurstProps) {
  return (
    <div className={kit.burst} style={{ transform: `rotate(${rotate}deg)` }}>
      <div className={kit.burstShape} style={{ width: size, height: size }}>
        <div className={kit.burstFill} style={{ background: fill, color: textColor }}>
          <span className={kit.burstText}>
            {text}
            {sub ? <span className={kit.burstSubText}>{sub}</span> : null}
          </span>
        </div>
      </div>
    </div>
  );
}

/* ---------- FlingSticker: drag + fling inertia + travel rotation ---------- */

interface FlingStickerProps {
  children: React.ReactNode;
  rotate: number;
  label: string;
}

export function FlingSticker({ children, rotate, label }: FlingStickerProps) {
  const reduce = useReducedMotion();
  const x = useMotionValue(0);
  // Rotation rides the horizontal travel — spins while dragging AND while
  // the inertia spring carries it home.
  const spin = useTransform(x, [-180, 180], [rotate - 16, rotate + 16]);

  return (
    <motion.div
      role='img'
      aria-label={label}
      drag={!reduce}
      dragSnapToOrigin
      dragTransition={{ bounceStiffness: 330, bounceDamping: 13, power: 0.7, timeConstant: 140 }}
      whileDrag={{ scale: 1.12, zIndex: 8 }}
      whileHover={reduce ? undefined : { scale: 1.06 }}
      style={{
        x,
        rotate: reduce ? rotate : spin,
        cursor: reduce ? 'default' : 'grab',
        touchAction: 'none',
      }}
    >
      {children}
    </motion.div>
  );
}
