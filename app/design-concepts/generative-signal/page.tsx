'use client';

// TEMPORARY DEV-ONLY ROUTE — new-ui-001 concept exploration.
// One of three parallel from-scratch UI directions being evaluated for a
// full redesign; this one is "generative-signal": a bold, motion-forward
// creative-tool aesthetic (Spline/Framer territory) for the marketing site
// and template-browsing moment. Not linked from any nav — delete this
// whole app/design-concepts/ subtree once a direction is chosen.
//
// Renders as a fixed, full-viewport overlay (its own scroll container) so
// it visually reads as a standalone page even though the shared root
// layout (app/layout.tsx) still mounts the production Header/Footer behind
// it — see docs/temp/NEW_UI_RESEARCH_generative-signal.md for why, and what
// a real migration would do instead (its own route-group root layout).

import * as React from 'react';
import { Bricolage_Grotesque, Instrument_Sans, IBM_Plex_Mono } from 'next/font/google';
import { SignalHero } from '@/components/design-concepts/generative-signal/signal-hero';
import { StyleTileSection } from '@/components/design-concepts/generative-signal/style-tile-section';
import { TemplateGallerySection } from '@/components/design-concepts/generative-signal/template-gallery-section';
import styles from './generative-signal.module.css';

const displayFont = Bricolage_Grotesque({
  subsets: ['latin'],
  variable: '--font-gs-display',
  display: 'swap',
});

const bodyFont = Instrument_Sans({
  subsets: ['latin'],
  variable: '--font-gs-body',
  display: 'swap',
});

const monoFont = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500'],
  variable: '--font-gs-mono',
  display: 'swap',
});

export default function GenerativeSignalPage() {
  const scrollRef = React.useRef<HTMLDivElement | null>(null);

  React.useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  return (
    <div
      ref={scrollRef}
      className={`${styles.page} ${displayFont.variable} ${bodyFont.variable} ${monoFont.variable}`}
    >
      <nav className={styles.nav}>
        <span className={styles.navBrand}>
          yls<span className={styles.navBrandDot}>/</span>signal
        </span>
        <div className={styles.navLinks}>
          <a href='#templates'>Templates</a>
          <a href='#system'>Design system</a>
          <a href='#footer'>Contact</a>
        </div>
        <button type='button' className={`${styles.btn} ${styles.btnSecondary}`}>
          Sign in
        </button>
      </nav>

      <SignalHero scrollRef={scrollRef} />

      <div id='system'>
        <StyleTileSection />
      </div>

      <div id='templates'>
        <TemplateGallerySection />
      </div>

      <footer id='footer' className={styles.footer}>
        <span>YLS // GENERATIVE-SIGNAL CONCEPT</span>
        <span>new-ui-001 · concept 1 of 3</span>
      </footer>

      <span className={styles.devBadge}>Dev preview — not linked in prod nav</span>
    </div>
  );
}
