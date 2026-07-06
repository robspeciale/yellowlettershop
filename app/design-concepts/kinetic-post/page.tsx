import * as React from 'react';
import type { Metadata } from 'next';
import { kpMono, kpSans } from '@/components/design-concepts/kinetic-post/fonts';
import { Masthead } from '@/components/design-concepts/kinetic-post/masthead';
import { Hero } from '@/components/design-concepts/kinetic-post/hero';
import { DispatchBoard } from '@/components/design-concepts/kinetic-post/dispatch-board';
import { ProductStrip } from '@/components/design-concepts/kinetic-post/product-strip';
import { StyleTile } from '@/components/design-concepts/kinetic-post/style-tile';
import tokens from '@/components/design-concepts/kinetic-post/tokens.module.css';

/**
 * TEMPORARY — dev-only concept route, not part of the shipping app.
 * Round 3: "Kinetic Post" — swiss-precision evolved into a motion-forward
 * machine. Same white ground, visible 12-column grid, and surgical logo
 * yellow (#FBD364) — but typography IS the machinery: a split-flap
 * dispatch board for campaigns (the signature moment), merge tokens that
 * shuffle in like flap cards, odometer KPIs, a nav underline that slides
 * between items, buttons whose yellow bar wipes up behind the label, and
 * table row numbers that flip on hover. Every animation is transform/
 * opacity only and degrades to a clean static page under
 * prefers-reduced-motion. Delete this tree once a direction is chosen.
 */

export const metadata: Metadata = {
  title: 'Kinetic Post — YLS concept route',
  robots: { index: false, follow: false },
};

export default function KineticPostConceptPage() {
  return (
    <div className={`${kpSans.variable} ${kpMono.variable} ${tokens.root}`}>
      <div className={tokens.devBadge}>
        <span className={tokens.square} aria-hidden='true' />
        <span>CONCEPT ROUTE - KINETIC-POST</span>
      </div>

      <Masthead />
      <Hero />
      <DispatchBoard />
      <ProductStrip />
      <StyleTile />

      <footer className={`${tokens.frame} ${tokens.footer}`}>
        <div className={tokens.footerInner}>
          <span className={tokens.kicker}>
            <span className={tokens.square} />
            Yellow Letter Shop
          </span>
          <span className={tokens.labelSoft}>
            Archivo + Plex Mono — typography as machinery, yellow as signal
          </span>
          <span className={tokens.labelSoft}>
            Round 3 — Kinetic Post (from Swiss Precision)
          </span>
        </div>
      </footer>
    </div>
  );
}
