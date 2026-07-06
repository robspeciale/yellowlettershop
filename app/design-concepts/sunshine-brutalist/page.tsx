/**
 * TEMPORARY — dev-only concept route, not part of the shipping app.
 * One of four parallel round-2 from-scratch UI redesign directions.
 * Delete this app/design-concepts/sunshine-brutalist +
 * components/design-concepts/sunshine-brutalist tree once a direction
 * is chosen and the real rebuild starts.
 *
 * Direction: "Sunshine Brutalist" — chunky, warm, playful neo-brutalism.
 * Cream ground, thick ink borders, hard offset shadows (zero blur), the
 * logo yellow (#FBD364) as bold card/CTA fills, sticker- and stamp-shaped
 * badges, and physical spring micro-interactions everywhere (buttons
 * squash into their shadow, cards tilt and pop, hero stamps drag and
 * snap back). Light-first, modern, hand-built — not nostalgic.
 */

import * as React from 'react';
import { gabarito, figtree } from '@/components/design-concepts/sunshine-brutalist/fonts';
import { ConceptNav, Hero, MarqueeStrip } from '@/components/design-concepts/sunshine-brutalist/hero';
import { ProductStrip } from '@/components/design-concepts/sunshine-brutalist/product-strip';
import { StyleTile } from '@/components/design-concepts/sunshine-brutalist/style-tile';
import base from '@/components/design-concepts/sunshine-brutalist/sunshine.module.css';

export default function SunshineBrutalistConceptPage() {
  return (
    <div className={`${gabarito.variable} ${figtree.variable} ${base.root}`}>
      <div className={base.devBadge}>CONCEPT ROUTE - SUNSHINE-BRUTALIST · dev only</div>
      <ConceptNav />
      <Hero />
      <MarqueeStrip />
      <ProductStrip />
      <StyleTile />
      <footer className={base.footer}>
        <span>Sunshine Brutalist — round-2 concept</span>
        <span>Yellow Letter Shop, reimagined</span>
      </footer>
    </div>
  );
}
