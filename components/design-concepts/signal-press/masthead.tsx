'use client';

// TEMPORARY — dev-only concept route (round 3, "signal-press").
// Masthead: utility strip + brand + nav with a SLIDING yellow underline
// (one shared motion element that springs between items on hover/focus and
// rests under the active link), plus letterpress actions.

import * as React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import tokens from './tokens.module.css';
import styles from './masthead.module.css';

const NAV_LINKS = [
  { label: 'Templates', href: '#top' },
  { label: 'List Builder', href: '#top' },
  { label: 'Operations', href: '#operations' },
  { label: 'System', href: '#system' },
] as const;

const UNDERLINE_SPRING = {
  type: 'spring',
  stiffness: 560,
  damping: 42,
  mass: 0.8,
} as const;

export function Masthead() {
  const reduced = useReducedMotion() ?? false;
  const [active] = React.useState(2);
  const [hot, setHot] = React.useState<number | null>(null);
  const current = hot ?? active;

  return (
    <div className={styles.masthead} id='top'>
      <div className={styles.utilityStrip}>
        <span>YLS OPS — DIRECT-MAIL PRESSWORK FOR REAL-ESTATE &amp; LOCAL BUSINESS</span>
        <span className={styles.utilityRight}>FORM PS-2026-0705 · US-48 + AK/HI</span>
      </div>

      <header className={`${tokens.frame} ${styles.bar}`}>
        <a className={styles.brand} href='#top'>
          <span className={styles.brandChip} aria-hidden='true'>
            YLS
          </span>
          <span className={styles.brandName}>Yellow Letter Shop</span>
        </a>

        <nav
          className={styles.nav}
          aria-label='Concept navigation'
          onPointerLeave={() => setHot(null)}
        >
          {NAV_LINKS.map((link, i) => (
            <a
              key={link.label}
              href={link.href}
              className={styles.navLink}
              data-current={i === current || undefined}
              onPointerEnter={() => setHot(i)}
              onFocus={() => setHot(i)}
              onBlur={() => setHot(null)}
            >
              {link.label}
              <AnimatePresence>
                {i === current && (
                  <motion.span
                    layoutId='press-nav-underline'
                    className={styles.underline}
                    aria-hidden='true'
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1 }}
                    exit={{ opacity: 0 }}
                    transition={reduced ? { duration: 0 } : UNDERLINE_SPRING}
                  />
                )}
              </AnimatePresence>
            </a>
          ))}
        </nav>

        <div className={styles.actions}>
          <button type='button' className={tokens.btnQuiet}>
            Sign in
          </button>
          <button type='button' className={tokens.btnInk}>
            Start a campaign
          </button>
        </div>
      </header>
    </div>
  );
}
