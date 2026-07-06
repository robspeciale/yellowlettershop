'use client';

import * as React from 'react';
import tokens from './tokens.module.css';
import tape from './tape.module.css';
import styles from './masthead.module.css';

/**
 * TEMPORARY — dev-only concept route (round 4, "parcel-post").
 * Dock-office masthead. Every nav link gets a designed hover (angled tape
 * swipe scales in behind the label), press (settle down 1.5px), and the
 * shared perforation focus ring from tokens.
 */

const LINKS = [
  { href: '#dock', label: 'The Dock' },
  { href: '#manifest', label: 'Manifest' },
  { href: '#rates', label: 'Rate Card' },
  { href: '#packing-slip', label: 'Packing Slip' },
] as const;

export function Masthead() {
  return (
    <header className={styles.bar}>
      <div className={`${tokens.frame} ${styles.inner}`}>
        <a href='#dock' className={styles.brand}>
          <span className={styles.brandPlate} aria-hidden='true'>
            YLS
          </span>
          <span className={styles.brandText}>
            <span className={styles.brandName}>Yellow Letter Shop</span>
            <span className={styles.brandSub}>Parcel Post · Dock 3</span>
          </span>
        </a>

        <nav className={styles.nav} aria-label='Concept sections'>
          {LINKS.map((l) => (
            <a key={l.href} href={l.href} className={styles.link}>
              {l.label}
            </a>
          ))}
        </nav>

        <a
          href='#manifest'
          className={`${tape.stampBtn} ${styles.cta}`}
          onClick={() => {
            window.dispatchEvent(new CustomEvent('pp-tear'));
          }}
        >
          Ship a campaign
        </a>
      </div>
    </header>
  );
}
