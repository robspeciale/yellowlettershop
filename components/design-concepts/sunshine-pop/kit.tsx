'use client';

/**
 * TEMPORARY — dev-only concept route (sunshine-pop).
 * Spring-loaded primitive kit: squash-press buttons, magnetic wrapper,
 * scroll reveals, thunk toggles/checkboxes, pills, chips, section heads.
 */

import * as React from 'react';
import { motion, useMotionValue, useReducedMotion, useSpring } from 'motion/react';
import { SHADOW, SPRING, SPRING_POP, SPRING_KNOB, INSTANT } from './tokens';
import kit from './kit.module.css';
import base from './pop.module.css';
import sx from './sections.module.css';

/* ---------- PopButton: inflates on hover, squashes into its shadow on press ---------- */

interface PopButtonProps {
  children: React.ReactNode;
  variant?: 'primary' | 'secondary' | 'coral';
  size?: 'md' | 'sm';
  className?: string;
  onClick?: () => void;
  ariaLabel?: string;
}

export function PopButton({
  children,
  variant = 'primary',
  size = 'md',
  className,
  onClick,
  ariaLabel,
}: PopButtonProps) {
  const reduce = useReducedMotion();
  return (
    <motion.button
      type='button'
      aria-label={ariaLabel}
      className={[kit.btn, className].filter(Boolean).join(' ')}
      data-variant={variant}
      data-size={size}
      style={{ boxShadow: SHADOW.btnRest }}
      whileHover={reduce ? undefined : { boxShadow: SHADOW.btnHover, x: -3, y: -3, scale: 1.02 }}
      whileTap={reduce ? undefined : { boxShadow: SHADOW.btnPressed, x: 5, y: 5, scale: 0.97 }}
      whileFocus={reduce ? undefined : { boxShadow: SHADOW.btnHover, x: -2, y: -2 }}
      transition={reduce ? INSTANT : SPRING_POP}
      onClick={onClick}
    >
      {children}
    </motion.button>
  );
}

/* ---------- Magnetic: children gravitate toward the cursor (rAF-gated) ---------- */

interface MagneticProps {
  children: React.ReactNode;
  strength?: number;
  className?: string;
}

export function Magnetic({ children, strength = 0.3, className }: MagneticProps) {
  const reduce = useReducedMotion();
  const ref = React.useRef<HTMLDivElement>(null);
  const raf = React.useRef<number | null>(null);
  const mx = useMotionValue(0);
  const my = useMotionValue(0);
  const x = useSpring(mx, { stiffness: 320, damping: 20, mass: 0.6 });
  const y = useSpring(my, { stiffness: 320, damping: 20, mass: 0.6 });

  React.useEffect(
    () => () => {
      if (raf.current !== null) cancelAnimationFrame(raf.current);
    },
    []
  );

  const move = (e: React.PointerEvent<HTMLDivElement>) => {
    if (reduce || raf.current !== null) return;
    const { clientX, clientY } = e;
    raf.current = requestAnimationFrame(() => {
      raf.current = null;
      const el = ref.current;
      if (!el) return;
      const r = el.getBoundingClientRect();
      mx.set((clientX - (r.left + r.width / 2)) * strength);
      my.set((clientY - (r.top + r.height / 2)) * strength);
    });
  };

  const leave = () => {
    mx.set(0);
    my.set(0);
  };

  return (
    <motion.div
      ref={ref}
      className={className}
      style={{ x, y, display: 'inline-flex' }}
      onPointerMove={move}
      onPointerLeave={leave}
    >
      {children}
    </motion.div>
  );
}

/* ---------- Reveal: staggered scroll-into-view entrance ---------- */

interface RevealProps {
  children: React.ReactNode;
  className?: string;
  delay?: number;
  rotate?: number;
}

export function Reveal({ children, className, delay = 0, rotate = 0 }: RevealProps) {
  const reduce = useReducedMotion();
  return (
    <motion.div
      className={className}
      initial={reduce ? false : { opacity: 0, y: 30, scale: 0.97, rotate }}
      whileInView={{ opacity: 1, y: 0, scale: 1, rotate: 0 }}
      viewport={{ once: true, margin: '-70px' }}
      transition={reduce ? INSTANT : { ...SPRING, delay }}
    >
      {children}
    </motion.div>
  );
}

/* ---------- PopToggle: switch whose knob thunks across with overshoot ---------- */

interface PopToggleProps {
  label: string;
  defaultOn?: boolean;
}

export function PopToggle({ label, defaultOn = false }: PopToggleProps) {
  const reduce = useReducedMotion();
  const [on, setOn] = React.useState(defaultOn);
  return (
    <motion.button
      type='button'
      role='switch'
      aria-checked={on}
      className={kit.toggleRow}
      onClick={() => setOn((v) => !v)}
      whileTap={reduce ? undefined : { scale: 0.965 }}
      transition={reduce ? INSTANT : SPRING}
    >
      <span className={kit.toggleLabel}>{label}</span>
      <span className={kit.toggleTrack} data-on={on || undefined}>
        <motion.span
          className={kit.toggleKnob}
          aria-hidden='true'
          animate={{ x: on ? 24 : 0, rotate: on ? 90 : 0 }}
          transition={reduce ? INSTANT : SPRING_KNOB}
        >
          {on ? '✓' : ''}
        </motion.span>
      </span>
    </motion.button>
  );
}

/* ---------- PopCheckbox: check springs in with overshoot ---------- */

interface PopCheckboxProps {
  label: string;
  defaultOn?: boolean;
}

export function PopCheckbox({ label, defaultOn = false }: PopCheckboxProps) {
  const reduce = useReducedMotion();
  const [on, setOn] = React.useState(defaultOn);
  return (
    <motion.button
      type='button'
      role='checkbox'
      aria-checked={on}
      className={kit.checkRow}
      onClick={() => setOn((v) => !v)}
      whileTap={reduce ? undefined : { scale: 0.94 }}
      transition={reduce ? INSTANT : SPRING}
    >
      <span className={kit.checkBox} data-on={on || undefined}>
        <motion.svg
          width='16'
          height='16'
          viewBox='0 0 16 16'
          fill='none'
          aria-hidden='true'
          initial={false}
          animate={{ scale: on ? 1 : 0, rotate: on ? 0 : -40 }}
          transition={reduce ? INSTANT : SPRING_KNOB}
        >
          <path d='M2.5 8.5 L6.5 12.5 L13.5 3.5' stroke='var(--ink)' strokeWidth='3' strokeLinecap='round' strokeLinejoin='round' />
        </motion.svg>
      </span>
      {label}
    </motion.button>
  );
}

/* ---------- Pill / Chip ---------- */

export type PillTone = 'logo' | 'y400' | 'cta' | 'ink' | 'coral' | 'outline';

const PILL_BG: Record<PillTone, string> = {
  logo: 'var(--yl-logo)',
  y400: 'var(--yl-400)',
  cta: 'var(--yl-cta)',
  ink: 'var(--ink)',
  coral: 'var(--coral)',
  outline: 'var(--card)',
};

interface PillProps {
  children: React.ReactNode;
  tone?: PillTone;
  sticker?: boolean;
}

export function Pill({ children, tone = 'outline', sticker = false }: PillProps) {
  return (
    <span
      className={[kit.pill, sticker ? kit.pillSticker : null].filter(Boolean).join(' ')}
      style={{
        background: PILL_BG[tone],
        color: tone === 'ink' ? 'var(--yl-logo)' : tone === 'coral' ? 'var(--card)' : 'var(--ink)',
      }}
    >
      {children}
    </span>
  );
}

/** Campaign/order status → tightened-palette pill tone. */
export const STATUS_TONE: Record<string, PillTone> = {
  'IN PRODUCTION': 'y400',
  DELIVERING: 'logo',
  DELIVERED: 'ink',
  DRAFT: 'outline',
  'ON HOLD': 'coral',
};

/** Status → swatch color used for table dots. */
export const STATUS_DOT: Record<PillTone, string> = {
  logo: 'var(--yl-logo)',
  y400: 'var(--yl-400)',
  cta: 'var(--yl-cta)',
  ink: 'var(--ink)',
  coral: 'var(--coral)',
  outline: 'var(--ground)',
};

interface ChipProps {
  children: React.ReactNode;
}

export function Chip({ children }: ChipProps) {
  return (
    <span className={kit.chip}>
      <span className={kit.chipDot} aria-hidden='true' />
      {children}
    </span>
  );
}

/* ---------- SectionHead ---------- */

interface SectionHeadProps {
  index: string;
  title: string;
  note?: string;
}

export function SectionHead({ index, title, note }: SectionHeadProps) {
  return (
    <Reveal className={sx.sectionHead} rotate={-0.6}>
      <span className={sx.sectionIndex}>{index}</span>
      <h2 className={`${base.display} ${sx.sectionTitle}`}>{title}</h2>
      {note ? <p className={sx.sectionNote}>{note}</p> : null}
    </Reveal>
  );
}
