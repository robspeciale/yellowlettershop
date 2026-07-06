'use client';

// TEMPORARY DEV-ONLY ROUTE — new-ui round-2 concept exploration.
// Direction: "signal-yellow" — logistics color-block. The logo yellow
// (#FBD364) used with the industrial confidence of DHL / Post-it / safety
// signage: yellow as DOMINANT SURFACE, near-black warm ink type, white
// utility zones for dense data. Graphic language drawn from real mail
// infrastructure: waybill rules, corner ticks, barcodes, stamp chips,
// monospace tracking numbers. Not linked from any nav — delete this whole
// app/design-concepts/ subtree once a direction is chosen.
//
// Renders as a fixed, full-viewport overlay (its own scroll container) so it
// reads as a standalone page even though the shared root layout still mounts
// the production Header/Footer behind it (same pattern as round 1).

import * as React from 'react';
import { Anton, Archivo, IBM_Plex_Mono } from 'next/font/google';
import { ConveyorHero } from '@/components/design-concepts/signal-yellow/conveyor-hero';
import { OpsStrip } from '@/components/design-concepts/signal-yellow/ops-strip';
import { StyleTile } from '@/components/design-concepts/signal-yellow/style-tile';
import { Barcode, SectionTag } from '@/components/design-concepts/signal-yellow/marks';
import styles from './signal-yellow.module.css';

const displayFont = Anton({
  weight: '400',
  subsets: ['latin'],
  variable: '--font-sy-display',
  display: 'swap',
});

const bodyFont = Archivo({
  subsets: ['latin'],
  variable: '--font-sy-body',
  display: 'swap',
});

const monoFont = IBM_Plex_Mono({
  weight: ['400', '500', '600'],
  subsets: ['latin'],
  variable: '--font-sy-mono',
  display: 'swap',
});

const NAV_LINKS = [
  { label: 'Templates', href: '#top' },
  { label: 'List Builder', href: '#top' },
  { label: 'Operations', href: '#operations' },
  { label: 'System', href: '#system' },
] as const;

const HERO_META = [
  'CASS-CERTIFIED VALIDATION',
  'NCOA MOVE-UPDATE',
  'PROOF BEFORE ANYTHING PRINTS',
  'PAY PER CAMPAIGN — NO SUBSCRIPTIONS',
] as const;

export default function SignalYellowPage() {
  React.useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  return (
    <div
      id='top'
      className={`${styles.page} ${displayFont.variable} ${bodyFont.variable} ${monoFont.variable}`}
    >
      <div className={styles.utilityStrip}>
        <span>YLS OPS — DIRECT-MAIL INFRASTRUCTURE FOR REAL-ESTATE &amp; LOCAL BUSINESS</span>
        <span className={styles.utilityRight}>MNFST YLS-2026-0705 · US-48 + AK/HI</span>
      </div>

      <header className={styles.header}>
        <a className={styles.brand} href='#top'>
          <span className={styles.brandMark} aria-hidden>
            <span className={styles.speedLines}>
              <i />
              <i />
              <i />
            </span>
            <span className={styles.brandChip}>YLS</span>
          </span>
          <span className={styles.brandName}>Yellow Letter Shop</span>
        </a>
        <nav className={styles.nav} aria-label='Concept navigation'>
          {NAV_LINKS.map((link) => (
            <a key={link.label} className={styles.navLink} href={link.href}>
              {link.label}
            </a>
          ))}
        </nav>
        <div className={styles.headerActions}>
          <button type='button' className={styles.btnOutline}>
            Sign in
          </button>
          <button type='button' className={styles.btnInk}>
            Start a campaign
          </button>
        </div>
      </header>

      <main>
        <section className={styles.hero}>
          <div className={styles.heroInner}>
            <div className={styles.heroTagRow}>
              <SectionTag index='01' label='DISPATCH' />
            </div>
            <h1 className={styles.heroTitle}>
              <span className={styles.heroLine}>Print.</span>
              <span className={`${styles.heroLine} ${styles.heroLineOutline}`}>Personalize.</span>
              <span className={styles.heroLine}>Dispatch.</span>
            </h1>
            <div className={styles.heroSide}>
              <p className={styles.heroSub}>
                Feed it a list and Yellow Letter Shop prints, validates, and moves every
                personalized piece like freight — tracked from press to porch.
              </p>
              <div className={styles.heroCtas}>
                <button type='button' className={`${styles.btnInk} ${styles.btnLarge}`}>
                  Start a campaign
                  <span aria-hidden>&nbsp;→</span>
                </button>
                <button type='button' className={`${styles.btnOutline} ${styles.btnLarge}`}>
                  Browse templates
                </button>
              </div>
              <ul className={styles.heroMeta}>
                {HERO_META.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>
          </div>
          <ConveyorHero />
        </section>

        <OpsStrip />
        <StyleTile />
      </main>

      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <span className={styles.footerWordmark}>Yellow Letter Shop</span>
          <Barcode className={styles.footerBarcode} />
          <div className={styles.footerMeta}>
            <span>YLS // SIGNAL-YELLOW · ROUND-2 CONCEPT 1 OF 4</span>
            <span>DEV ROUTE — NOT LINKED IN PRODUCTION NAV</span>
          </div>
        </div>
      </footer>

      <span className={styles.devBadge}>CONCEPT ROUTE - SIGNAL-YELLOW · DEV ONLY</span>
    </div>
  );
}
