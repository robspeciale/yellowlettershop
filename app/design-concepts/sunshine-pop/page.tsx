/**
 * TEMPORARY — dev-only concept route, not part of the shipping app.
 * One of four parallel round-3 concept directions.
 * Delete this app/design-concepts/sunshine-pop +
 * components/design-concepts/sunshine-pop tree once a direction is
 * chosen and the real rebuild starts.
 *
 * Direction: "Sunshine Pop" — sunshine-brutalist EVOLVED. Same bones
 * (cream ground, thick ink borders, hard zero-blur offset shadows,
 * stamp stickers), tightened palette (brand yellows + ink + cream +
 * ONE coral accent), and a serious physicality upgrade: a multi-stage
 * "MAIL IT" hero button (inflate → THUNK → particle burst → postmark
 * SENT), fling-inertia stickers that spin home, cursor-tilt cards with
 * counter-shifting hard shadows, thunk toggles/checkboxes, corner-peel
 * stamps, nudging table rows, sliding nav ink, magnetic CTAs, and
 * count-up KPIs. Light-first. Transform/opacity only. Reduced-motion
 * clean.
 */

import * as React from 'react';
import { bricolage, figtree, splineMono } from '@/components/design-concepts/sunshine-pop/fonts';
import { PopNav, Hero, MarqueeStrip } from '@/components/design-concepts/sunshine-pop/hero';
import { ProductStrip } from '@/components/design-concepts/sunshine-pop/product-strip';
import { StyleTile } from '@/components/design-concepts/sunshine-pop/style-tile';
import base from '@/components/design-concepts/sunshine-pop/pop.module.css';

export default function SunshinePopConceptPage() {
  return (
    <div className={`${bricolage.variable} ${figtree.variable} ${splineMono.variable} ${base.root}`}>
      <div className={base.devBadge}>CONCEPT ROUTE - SUNSHINE-POP · dev only</div>
      <PopNav />
      <Hero />
      <MarqueeStrip />
      <ProductStrip />
      <StyleTile />
      <footer className={base.footer}>
        <span>Sunshine Pop — round-3 concept</span>
        <span>Yellow Letter Shop, spring-loaded</span>
      </footer>
    </div>
  );
}
