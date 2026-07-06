import * as React from 'react';
import tokens from './tokens.module.css';
import styles from './masthead.module.css';

/**
 * TEMPORARY — dev-only concept route (round 2, "swiss-precision").
 * Masthead: tight-caps wordmark with the yellow square mark, nav with
 * yellow active underline, ink-solid CTA. One hard ink rule below.
 */

const NAV = [
  { label: 'Campaigns', active: true },
  { label: 'Orders', active: false },
  { label: 'Mailing lists', active: false },
  { label: 'Tracking', active: false },
  { label: 'Pricing', active: false },
] as const;

export function Masthead() {
  return (
    <header className={`${tokens.frame} ${styles.masthead}`}>
      <div className={styles.inner}>
        <span className={styles.wordmark}>
          <span className={tokens.square} />
          Yellow&nbsp;Letter&nbsp;Shop
        </span>

        <nav className={styles.nav} aria-label='Concept navigation'>
          {NAV.map((item) => (
            <a
              key={item.label}
              href='#'
              className={item.active ? styles.navItemActive : styles.navItem}
              aria-current={item.active ? 'page' : undefined}
            >
              {item.label}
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
