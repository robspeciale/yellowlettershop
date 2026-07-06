import * as React from 'react';
import type { Metadata } from 'next';
import { ppDisplay, ppBody, ppMono } from '@/components/design-concepts/parcel-post/fonts';
import { Masthead } from '@/components/design-concepts/parcel-post/masthead';
import { Hero } from '@/components/design-concepts/parcel-post/hero';
import { Manifest } from '@/components/design-concepts/parcel-post/manifest';
import { StyleTile } from '@/components/design-concepts/parcel-post/style-tile';
import tokens from '@/components/design-concepts/parcel-post/tokens.module.css';

/**
 * TEMPORARY — dev-only concept route, not part of the shipping app.
 * Round 4: "Parcel Post" — the shipping-materials story. Kraft-cardboard
 * ground (fiber noise, corrugation flutes at section boundaries), dense
 * content on white SHIPPING LABEL panels, and the brand yellow cast as
 * PACKING TAPE: the hero carton tapes itself shut on load, the CTA is a
 * tape strip, and a perforated tear strip unzips the manifest open.
 * Barcodes take a scan sweep, labels peel on hover, THIS SIDE UP spins
 * itself correct, KPIs read as freight-scale weight dials. Delete this
 * tree once a direction is chosen.
 */

export const metadata: Metadata = {
  title: 'Parcel Post — YLS concept route',
  robots: { index: false, follow: false },
};

export default function ParcelPostConceptPage() {
  return (
    <div
      className={`${ppDisplay.variable} ${ppBody.variable} ${ppMono.variable} ${tokens.root}`}
    >
      <div className={tokens.devBadge}>
        <span className={tokens.devBadgeDot} aria-hidden='true' />
        <span>CONCEPT ROUTE - PARCEL-POST</span>
      </div>

      <Masthead />
      <Hero />
      <div className={tokens.flutes} aria-hidden='true' />
      <Manifest />
      <div className={tokens.flutes} aria-hidden='true' />
      <StyleTile />
      <div className={tokens.flutesTight} aria-hidden='true' />

      <footer className={`${tokens.frame} ${tokens.footer}`}>
        <div className={tokens.footerInner}>
          <span className={tokens.kicker}>
            <span className={tokens.kickerBox} aria-hidden='true' />
            Yellow Letter Shop
          </span>
          <span className={tokens.footerMeta}>
            Oswald + Barlow + Share Tech Mono — kraft, labels &amp; packing tape
          </span>
          <span className={tokens.footerMeta}>Round 4 — Parcel Post · Dock 3</span>
        </div>
      </footer>
    </div>
  );
}
