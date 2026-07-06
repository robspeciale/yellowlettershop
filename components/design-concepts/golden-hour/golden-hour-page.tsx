/**
 * TEMPORARY — dev-only concept route ("golden-hour"), not shipping UI.
 * One of four parallel round-2 from-scratch UI redesign directions.
 * Delete app/design-concepts/golden-hour + components/design-concepts/
 * golden-hour once a direction is chosen.
 *
 * Direction: "Golden Hour" — premium daylight SaaS. Warm-white ground,
 * glassy elevated cards, and the logo yellow (#FBD364) evolved into
 * gold-as-light: a volumetric sun in the hero, cursor-tracked sheens,
 * gilded 1px edges. Mercury/Ramp register — serious money software,
 * but warm. Fonts: Onest (display) + Albert Sans (body).
 */

import * as React from 'react';

import { ghBody, ghDisplay } from './fonts';
import { GhHero } from './hero';
import { StatRow } from './stat-row';
import { CampaignTable } from './campaign-table';
import { TrackingPanel } from './tracking-panel';
import { StyleTile } from './style-tile';
import tokens from './gh-tokens.module.css';
import product from './gh-product.module.css';

export function GoldenHourConcept() {
  return (
    <div
      className={`${ghDisplay.variable} ${ghBody.variable} ${tokens.tokens} ${tokens.page}`}
    >
      <div className={tokens.devBadge}>
        <span className={tokens.devBadgeDot} aria-hidden />
        <span>CONCEPT ROUTE - GOLDEN-HOUR</span>
      </div>

      <GhHero />

      <section className={tokens.sectionDeep} id="campaigns">
        <div className={tokens.container}>
          <span className={tokens.kicker}>The product</span>
          <h2 className={tokens.sectionTitle}>
            Serious software for serious mail.
          </h2>
          <p className={tokens.sectionLede}>
            Campaigns, orders, and per-piece USPS tracking on one calm surface.
            Dense where it needs to be, quiet everywhere else — and every card
            catches the light as you move.
          </p>
          <StatRow />
          <div className={product.productGrid} id="tracking">
            <CampaignTable />
            <TrackingPanel />
          </div>
        </div>
      </section>

      <section className={tokens.section} id="style-tile">
        <div className={tokens.container}>
          <span className={tokens.kicker}>Style tile</span>
          <h2 className={tokens.sectionTitle}>Gold as light, not paint.</h2>
          <p className={tokens.sectionLede}>
            The system in one card set: the brand-yellow family working as
            illumination, a two-face type scale, and the action grammar. The
            stat row and campaigns table above run on these exact tokens.
          </p>
          <StyleTile />
        </div>
      </section>

      <div className={tokens.container}>
        <footer className={tokens.footer}>
          <span>Golden Hour — round-2 concept · Yellow Letter Shop</span>
          <span>Warm daylight · glass elevation · gilded light</span>
        </footer>
      </div>
    </div>
  );
}
