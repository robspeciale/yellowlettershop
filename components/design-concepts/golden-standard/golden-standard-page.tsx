/**
 * TEMPORARY — dev-only concept route ("golden-standard"), not shipping UI.
 * Round-3 concept: "Golden Standard" — golden-hour evolved. Same premium
 * daylight register (warm-white ground, glass, Onest + Albert Sans), but
 * gold is now STRUCTURAL: gilded hairline rules between sections, gold
 * numerals and sparklines, and a standing sun-gradient panel that exists
 * with zero pointer input. Interaction is the upgrade axis — 3D tilt
 * cards with parallax depths and a cursor-lit gilded border, liquid-gold
 * buttons, count-up KPIs, a sliding gold tab pill, and a gold-pour input.
 */

import * as React from 'react';

import { gsBody, gsDisplay } from './fonts';
import { GsHero } from './hero';
import { StatRow, ProductTabs } from './product-strip';
import { StyleTile } from './style-tile';
import { Reveal } from './reveal';
import tokens from './gs-tokens.module.css';
import chrome from './gs-chrome.module.css';

function GildedRule({ num, label }: { num: string; label: string }) {
  return (
    <div className={tokens.container}>
      <div className={chrome.gildedRule} aria-hidden>
        <span className={chrome.gildedOrdinal}>
          <span className={chrome.gildedOrdinalNum}>{num}</span>
          {label}
        </span>
      </div>
    </div>
  );
}

export function GoldenStandardConcept() {
  return (
    <div
      className={`${gsDisplay.variable} ${gsBody.variable} ${tokens.tokens} ${tokens.page}`}
    >
      <div className={chrome.devBadge}>
        <span className={chrome.devBadgeDot} aria-hidden />
        <span>CONCEPT ROUTE - GOLDEN-STANDARD</span>
      </div>

      <GsHero />

      <GildedRule num="01" label="The product" />

      <section className={tokens.sectionDeep} id="campaigns">
        <span id="tracking" />
        <span id="templates" />
        <div className={tokens.container}>
          <Reveal>
            <span className={tokens.kicker}>The product</span>
            <h2 className={tokens.sectionTitle}>
              Serious software, held to the gold standard.
            </h2>
            <p className={tokens.sectionLede}>
              Campaigns, orders, and per-piece USPS tracking on one calm
              surface. The numbers count themselves in, the sparklines draw
              themselves on, and every card answers the cursor.
            </p>
          </Reveal>
          <StatRow />
          <Reveal delay={0.1}>
            <div id="orders">
              <ProductTabs />
            </div>
          </Reveal>
        </div>
      </section>

      <GildedRule num="02" label="Style tile" />

      <section className={tokens.section} id="style-tile">
        <div className={tokens.container}>
          <Reveal>
            <span className={tokens.kicker}>Style tile</span>
            <h2 className={tokens.sectionTitle}>
              Gold that stands without the cursor.
            </h2>
            <p className={tokens.sectionLede}>
              The system in one card set: the brand-gold family with hex
              labels, a two-face type scale, the action grammar with its
              hover and pressed states — and a dense table where the system
              goes quiet.
            </p>
          </Reveal>
          <Reveal delay={0.08}>
            <StyleTile />
          </Reveal>
        </div>
      </section>

      <div className={tokens.container}>
        <div className={chrome.footerRule} aria-hidden />
        <footer className={chrome.footer}>
          <span>Golden Standard — round-3 concept · Yellow Letter Shop</span>
          <span>Structural gold · glass elevation · answered cursors</span>
        </footer>
      </div>
    </div>
  );
}
