'use client';

/**
 * TEMPORARY — dev-only concept route (sunshine-brutalist).
 * Shared neo-brutalist primitives: squash-press buttons, tilt-pop cards,
 * postage stamps (perforated mask), starburst stickers, status pills.
 */

import * as React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { SHADOW, SPRING, INSTANT } from './tokens';
import base from './sunshine.module.css';
import sx from './sections.module.css';

/* ---------- BrutButton: squashes into its hard shadow on press ---------- */

interface BrutButtonProps {
  children: React.ReactNode;
  variant?: 'primary' | 'secondary';
  size?: 'md' | 'sm';
  className?: string;
  onClick?: () => void;
  ariaLabel?: string;
}

export function BrutButton({
  children,
  variant = 'primary',
  size = 'md',
  className,
  onClick,
  ariaLabel,
}: BrutButtonProps) {
  const reduce = useReducedMotion();
  return (
    <motion.button
      type='button'
      aria-label={ariaLabel}
      className={[base.btn, className].filter(Boolean).join(' ')}
      data-variant={variant}
      data-size={size}
      style={{ boxShadow: SHADOW.btnRest }}
      whileHover={{ boxShadow: SHADOW.btnHover, x: -2, y: -2 }}
      whileTap={{ boxShadow: SHADOW.btnPressed, x: 3, y: 3 }}
      transition={reduce ? INSTANT : SPRING}
      onClick={onClick}
    >
      {children}
    </motion.button>
  );
}

/* ---------- TiltCard: tilts 1–2deg and pops its shadow on hover ---------- */

interface TiltCardProps {
  children: React.ReactNode;
  className?: string;
  tilt?: number;
  style?: React.CSSProperties;
}

export function TiltCard({ children, className, tilt = -1.3, style }: TiltCardProps) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={className}
      style={{ boxShadow: SHADOW.cardRest, ...style }}
      whileHover={{ rotate: tilt, x: -3, y: -3, boxShadow: SHADOW.cardPop }}
      transition={reduce ? INSTANT : SPRING}
    >
      {children}
    </motion.div>
  );
}

/* ---------- Stamp: postage-stamp badge with perforated edges ---------- */

interface StampProps {
  title: string;
  sub?: string;
  glyph?: string;
  fill: string;
  rotate?: number;
}

export function Stamp({ title, sub, glyph, fill, rotate = 0 }: StampProps) {
  return (
    <div className={sx.stamp} style={{ transform: `rotate(${rotate}deg)` }}>
      <div className={sx.stampBody}>
        <div className={sx.stampInner} style={{ background: fill }}>
          {glyph ? (
            <span className={sx.stampGlyph} aria-hidden='true'>
              {glyph}
            </span>
          ) : null}
          <span className={sx.stampTitle}>{title}</span>
          {sub ? <span className={sx.stampSub}>{sub}</span> : null}
        </div>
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
    <div className={sx.burst} style={{ transform: `rotate(${rotate}deg)` }}>
      <div className={sx.burstShape} style={{ width: size, height: size }}>
        <div className={sx.burstFill} style={{ background: fill, color: textColor }}>
          <span className={sx.burstText}>
            {text}
            {sub ? <span className={sx.burstSubText}>{sub}</span> : null}
          </span>
        </div>
      </div>
    </div>
  );
}

/* ---------- Pill: bordered status/label badge ---------- */

export type PillTone = 'yellow' | 'sky' | 'leaf' | 'coral' | 'outline' | 'ink';

const PILL_BG: Record<PillTone, string> = {
  yellow: 'var(--yl-400)',
  sky: 'var(--sky)',
  leaf: 'var(--leaf)',
  coral: 'var(--coral)',
  outline: 'var(--card)',
  ink: 'var(--ink)',
};

interface PillProps {
  children: React.ReactNode;
  tone?: PillTone;
  sticker?: boolean;
}

export function Pill({ children, tone = 'outline', sticker = false }: PillProps) {
  return (
    <span
      className={[sx.pill, sticker ? sx.pillSticker : null].filter(Boolean).join(' ')}
      style={{ background: PILL_BG[tone], color: tone === 'ink' ? 'var(--yl-logo)' : 'var(--ink)' }}
    >
      {children}
    </span>
  );
}

/** Campaign/order status → pill tone + dot color. */
export const STATUS_TONE: Record<string, PillTone> = {
  'IN PRODUCTION': 'yellow',
  DELIVERING: 'sky',
  DELIVERED: 'leaf',
  DRAFT: 'outline',
  'ON HOLD': 'coral',
};

/* ---------- SectionHead: numbered sticker + display title ---------- */

interface SectionHeadProps {
  index: string;
  title: string;
  note?: string;
}

export function SectionHead({ index, title, note }: SectionHeadProps) {
  return (
    <div className={sx.sectionHead}>
      <span className={sx.sectionIndex}>{index}</span>
      <h2 className={`${base.display} ${sx.sectionTitle}`}>{title}</h2>
      {note ? <p className={sx.sectionNote}>{note}</p> : null}
    </div>
  );
}
