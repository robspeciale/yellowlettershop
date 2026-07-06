'use client';

import * as React from 'react';
import { motion } from 'motion/react';
import { useReducedMotionSafe } from './use-reduced-motion-safe';
import tokens from './tokens.module.css';
import styles from './masthead.module.css';

/**
 * TEMPORARY — dev-only concept route (round 3, "kinetic-post").
 *
 * Masthead: wordmark with the yellow square mark, and a nav whose single
 * yellow underline SLIDES between items (shared layoutId) — it follows
 * hover/focus and returns home to the active item on leave. CTAs use the
 * token wipe-up buttons. One hard ink rule below.
 */

const NAV = [
  { label: 'Campaigns', active: true },
  { label: 'Orders', active: false },
  { label: 'Mailing lists', active: false },
  { label: 'Tracking', active: false },
  { label: 'Pricing', active: false },
] as const;

export function Masthead() {
  const reduced = useReducedMotionSafe();
  const activeIndex = NAV.findIndex((n) => n.active);
  const [hot, setHot] = React.useState<number>(activeIndex);

  return (
    <header className={`${tokens.frame} ${styles.masthead}`}>
      <div className={styles.inner}>
        <span className={styles.wordmark}>
          <span className={tokens.square} />
          Yellow&nbsp;Letter&nbsp;Shop
        </span>

        <nav
          className={styles.nav}
          aria-label='Concept navigation'
          onMouseLeave={() => setHot(activeIndex)}
        >
          {NAV.map((item, i) => (
            <a
              key={item.label}
              href='#'
              className={item.active ? styles.navItemActive : styles.navItem}
              aria-current={item.active ? 'page' : undefined}
              onMouseEnter={() => setHot(i)}
              onFocus={() => setHot(i)}
              onBlur={() => setHot(activeIndex)}
              onClick={(e) => e.preventDefault()}
            >
              {item.label}
              {hot === i ? (
                <motion.span
                  layoutId='kp-nav-line'
                  className={styles.navLine}
                  transition={
                    reduced
                      ? { duration: 0 }
                      : { type: 'spring', stiffness: 620, damping: 46 }
                  }
                />
              ) : null}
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
      </div>
    </header>
  );
}
