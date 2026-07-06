'use client';

// TEMPORARY DEV-ONLY ROUTE — new-ui round-3 concept exploration.
// Direction: "signal-press" — a FUSION of signal-yellow's industrial
// color-block confidence and swiss-precision's visible-grid discipline.
// White ground structured by hairline 12-column rules; massive logo-yellow
// (#FBD364) zones snapped exactly to those columns; Anton display + Archivo
// body + IBM Plex Mono meta; waybill/barcode/stamp language aligned to
// rules, never scattered. Round-3 upgrade axis: interaction richness —
// the hero headline PRINTS on yellow bars (click to re-run), the primary
// CTA is magnetic, every button is letterpress, nav underline slides, KPI
// numerals roll like odometers, table rows slide a yellow stamp-edge in.
//
// Renders as a fixed full-viewport overlay (its own scroll container) so it
// reads standalone even though the shared root layout mounts the production
// Header/Footer behind it (same pattern as signal-yellow, round 2).
// Not linked from any nav — delete app/design-concepts/ once a direction
// is chosen.

import * as React from 'react';
import { pressBody, pressDisplay, pressMono } from '@/components/design-concepts/signal-press/fonts';
import { Masthead } from '@/components/design-concepts/signal-press/masthead';
import { Hero } from '@/components/design-concepts/signal-press/hero';
import { OpsStrip } from '@/components/design-concepts/signal-press/ops-strip';
import { StyleTile } from '@/components/design-concepts/signal-press/style-tile';
import { Barcode } from '@/components/design-concepts/signal-press/marks';
import tokens from '@/components/design-concepts/signal-press/tokens.module.css';

export default function SignalPressPage() {
  React.useEffect(() => {
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = previousOverflow;
    };
  }, []);

  return (
    <div
      className={`${tokens.root} ${pressDisplay.variable} ${pressBody.variable} ${pressMono.variable}`}
    >
      <Masthead />

      <main>
        <Hero />
        <OpsStrip />
        <StyleTile />
      </main>

      <footer className={`${tokens.frame} ${tokens.footer}`}>
        <div className={tokens.footerInner}>
          <span className={tokens.footerWordmark}>Yellow Letter Shop</span>
          <Barcode />
          <div>
            <span className={tokens.labelSoft}>
              YLS // SIGNAL-PRESS · ROUND-3 FUSION — SIGNAL-YELLOW × SWISS-PRECISION
            </span>
            <br />
            <span className={tokens.labelSoft}>
              DEV ROUTE — NOT LINKED IN PRODUCTION NAV
            </span>
          </div>
        </div>
      </footer>

      <span className={tokens.devBadge}>
        <span className={tokens.square} aria-hidden='true' />
        CONCEPT ROUTE - SIGNAL-PRESS
      </span>
    </div>
  );
}
