/**
 * TEMPORARY — dev-only concept route ("golden-standard"), not shipping UI.
 * Nav mock + hero. The right column is the STANDING sun panel — a warm
 * gold-gradient surface that exists with zero pointer input — holding the
 * signature 3D tilt cards (parallax letter preview + floating chips).
 * Hovering the primary CTA subtly brightens the sun (CSS :has).
 */

import * as React from 'react';

import { Magnetic } from './magnetic';
import { TiltCard, tiltLayers } from './tilt-card';
import tokens from './gs-tokens.module.css';
import nav from './gs-nav.module.css';
import styles from './gs-hero.module.css';
import tilt from './gs-tilt.module.css';

const NAV_LINKS = ['Campaigns', 'Orders', 'Tracking', 'Templates'] as const;

function GsNav() {
  return (
    <nav className={nav.nav} aria-label="Golden Standard concept">
      <a className={nav.wordmark} href="#top">
        <span className={nav.wordmarkSun} aria-hidden />
        Yellow Letter Shop
      </a>
      <div className={nav.navLinks}>
        {NAV_LINKS.map((link, index) => (
          <a
            key={link}
            className={index === 0 ? nav.navLinkActive : nav.navLink}
            href={`#${link.toLowerCase()}`}
          >
            {link}
          </a>
        ))}
      </div>
      <div className={nav.navActions}>
        <a className={tokens.btnQuiet} href="#signin">
          <span className={tokens.btnLabel}>Sign in</span>
        </a>
        <a className={tokens.btnPrimary} href="#start">
          <span className={tokens.btnLabel}>Start a campaign</span>
        </a>
      </div>
    </nav>
  );
}

function ShowcaseCards() {
  return (
    <div className={styles.sunPanelCards}>
      <TiltCard className={styles.heroCardMain} maxTilt={8}>
        <div className={tilt.showcaseBody}>
          <div className={tilt.showcaseMeta}>
            <div>
              <span className={tilt.showcaseId}>ORDER YLS-20841</span>
              <span className={tilt.showcaseName}>
                Absentee Owners — Maricopa Co.
              </span>
            </div>
            <span className={tilt.showcaseQty}>2,500</span>
          </div>
          <div className={`${tiltLayers.mid} ${tilt.letter}`}>
            <span className={tilt.letterStamp} aria-hidden />
            <span className={tilt.letterLine} aria-hidden />
            <span className={tilt.letterLine} aria-hidden />
            <span className={tilt.letterLineShort} aria-hidden />
            <span className={tilt.letterSig}>— hand-addressed for you</span>
          </div>
          <span className={`${tiltLayers.top} ${tilt.floatChipA}`}>
            <span className={tilt.floatDot} aria-hidden />
            Proof approved
          </span>
          <span className={`${tiltLayers.top} ${tilt.floatChipB}`}>
            <span className={tilt.floatDot} aria-hidden />
            4.7% response · 90d
          </span>
        </div>
      </TiltCard>

      <TiltCard className={styles.heroCardAlt} maxTilt={7}>
        <div className={tilt.altBody}>
          <span className={tilt.showcaseId}>LIVE TRACKING</span>
          <div className={`${tiltLayers.mid} ${tilt.altRoute}`}>
            Entered USPS — SCF Phoenix AZ
          </div>
          <div className={`${tiltLayers.mid} ${tilt.altBar}`}>
            <span className={tilt.altBarFill} aria-hidden />
          </div>
          <p className={tilt.altHint}>
            IMb scans from 850–853 · in-home Jul 9–11
          </p>
        </div>
      </TiltCard>
    </div>
  );
}

export function GsHero() {
  return (
    <header className={styles.hero} id="top">
      <div className={styles.haze} aria-hidden />
      <div className={tokens.container}>
        <GsNav />
        <div className={styles.heroInner}>
          <div className={styles.heroCopy}>
            <span className={tokens.kicker}>Direct mail, held to a standard</span>
            <h1 className={styles.headline}>
              Every deal starts with a letter.{' '}
              <span className={styles.headlineGold}>
                Send the golden standard.
              </span>
            </h1>
            <p className={styles.subcopy}>
              Upload a list, personalize every piece, and follow each letter
              to the doorstep. Campaigns that took weeks now take an
              afternoon — no subscriptions, pay per campaign.
            </p>
            <div className={styles.heroCtas}>
              <Magnetic>
                <a
                  className={`${tokens.btnPrimary} ${styles.ctaSun}`}
                  href="#start"
                >
                  <span className={tokens.btnLabel}>Start a campaign</span>
                </a>
              </Magnetic>
              <a className={tokens.btnQuiet} href="#tracking">
                <span className={tokens.btnLabel}>See live tracking</span>
              </a>
            </div>
            <div className={styles.proofLine}>
              <a className={styles.proofChip} href="#campaigns">
                CASS-certified addresses
              </a>
              <a className={styles.proofChip} href="#tracking">
                USPS tracking built in
              </a>
              <a className={styles.proofChip} href="#style-tile">
                Proof approval before capture
              </a>
            </div>
          </div>

          <div className={styles.sunPanel}>
            <span className={styles.sunDisc} aria-hidden />
            <span className={styles.sunGlowBoost} aria-hidden />
            <ShowcaseCards />
            <div className={styles.sunPanelFoot}>
              <span>Golden hour</span>
              <span className={styles.sunPanelFootRule} aria-hidden />
              <span>held all day</span>
            </div>
          </div>
        </div>
      </div>
    </header>
  );
}
