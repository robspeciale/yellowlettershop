import * as React from 'react';
import type { Metadata } from 'next';
import { interTight } from '@/components/design-concepts/swiss-precision/fonts';
import { Masthead } from '@/components/design-concepts/swiss-precision/masthead';
import { Hero } from '@/components/design-concepts/swiss-precision/hero';
import { ProductStrip } from '@/components/design-concepts/swiss-precision/product-strip';
import { StyleTile } from '@/components/design-concepts/swiss-precision/style-tile';
import tokens from '@/components/design-concepts/swiss-precision/tokens.module.css';

/**
 * TEMPORARY — dev-only concept route, not part of the shipping app.
 * Round 2, direction 01/04: "Swiss Precision" — a typographic poster.
 *
 * Pure white ground, a strict VISIBLE grid (the hairline rules are the
 * design), enormous tight-tracked grotesk type flush to that grid, and the
 * logo yellow (#FBD364) used surgically: highlight bars, active underlines,
 * big numbers, a recurring yellow square — never a background wash.
 * Signature moment: the kinetic mail-merge headline (personalization IS
 * the product). Delete this tree once a direction is chosen.
 */

export const metadata: Metadata = {
  title: 'Swiss Precision — YLS concept route',
  robots: { index: false, follow: false },
};

export default function SwissPrecisionConceptPage() {
  return (
    <div className={`${interTight.variable} ${tokens.root}`}>
      <div className={tokens.devBadge}>
        <span className={tokens.square} aria-hidden='true' />
        <span>CONCEPT ROUTE - SWISS-PRECISION</span>
      </div>

      <Masthead />
      <Hero />
      <ProductStrip />
      <StyleTile />

      <footer className={`${tokens.frame} ${tokens.footer}`}>
        <div className={tokens.footerInner}>
          <span className={tokens.kicker}>
            <span className={tokens.square} />
            Yellow Letter Shop
          </span>
          <span className={tokens.labelSoft}>
            Set in Inter Tight — one family, five roles, 12 columns
          </span>
          <span className={tokens.labelSoft}>
            Round 2 · direction 01 / 04 — Swiss Precision
          </span>
        </div>
      </footer>
    </div>
  );
}
