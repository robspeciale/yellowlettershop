/**
 * TEMPORARY — dev-only concept route ("golden-hour"), not shipping UI.
 * In-page nav mock + hero: volumetric sun backdrop (HeroSun), headline,
 * CTAs, and a floating glass card cluster previewing the product.
 */

import * as React from 'react';

import { HeroSun } from './hero-sun';
import { SheenCard } from './sheen-card';
import { Spark } from './stat-row';
import tokens from './gh-tokens.module.css';
import styles from './gh-hero.module.css';
import product from './gh-product.module.css';

const NAV_LINKS = ['Campaigns', 'Audiences', 'Tracking', 'Templates'];

function GhNav() {
  return (
    <nav className={styles.nav} aria-label="Golden Hour concept">
      <a className={styles.wordmark} href="#top">
        <span className={styles.wordmarkSun} aria-hidden />
        Yellow Letter Shop
      </a>
      <div className={styles.navLinks}>
        {NAV_LINKS.map((link) => (
          <a key={link} className={styles.navLink} href={`#${link.toLowerCase()}`}>
            {link}
          </a>
        ))}
      </div>
      <div className={styles.navActions}>
        <a className={tokens.btnQuiet} href="#signin">
          Sign in
        </a>
        <a className={tokens.btnPrimary} href="#start">
          Start a campaign
        </a>
      </div>
    </nav>
  );
}

export function GhHero() {
  return (
    <header className={styles.hero} id="top">
      <HeroSun />
      <div className={tokens.container}>
        <GhNav />
        <div className={styles.heroInner}>
          <div className={styles.heroCopy}>
            <span className={tokens.kicker}>Direct mail, modernized</span>
            <h1 className={styles.headline}>
              Every deal starts with a letter.{' '}
              <span className={styles.headlineGold}>Send yours in its best light.</span>
            </h1>
            <p className={styles.subcopy}>
              Upload a list, personalize every piece, and follow each letter to
              the doorstep. Yellow Letter Shop turns campaigns that took weeks
              into an afternoon — no subscriptions, pay per campaign.
            </p>
            <div className={styles.heroCtas}>
              <a className={tokens.btnPrimary} href="#start">
                Start a campaign
              </a>
              <a className={tokens.btnQuiet} href="#tracking">
                See live tracking
              </a>
            </div>
            <div className={styles.proofLine}>
              <span className={styles.proofItem}>CASS-certified addresses</span>
              <span className={styles.proofItem}>USPS tracking built in</span>
              <span className={styles.proofItem}>Proof approval before a cent is captured</span>
            </div>
          </div>

          <div className={styles.heroCards}>
            <SheenCard className={styles.heroCardTilt}>
              <div className={product.statCard}>
                <p className={product.statLabel}>Response rate · 90 days</p>
                <div className={product.statValueRow}>
                  <span className={product.statValue}>4.7%</span>
                  <span className={product.statDelta}>+0.6 pt</span>
                </div>
                <div className={product.statFoot}>
                  <span className={product.statHint}>1,204 replies · 12 campaigns</span>
                  <Spark
                    id="gh-hero-spark"
                    points={[30, 28, 34, 33, 40, 38, 44, 43, 47, 50]}
                  />
                </div>
              </div>
            </SheenCard>

            <SheenCard className={styles.heroCardTiltAlt}>
              <div className={product.statCard}>
                <p className={product.statLabel}>Live tracking</p>
                <div className={product.orderMeta}>
                  <div>
                    <span className={product.orderId}>ORDER YLS-20841</span>
                    <span className={product.orderName}>
                      Entered USPS — SCF Phoenix AZ
                    </span>
                  </div>
                  <span className={product.orderQty}>2,500</span>
                </div>
                <p className={product.statHint}>
                  Yellow letters, hand-addressed style · estimated in-home Jul 9–11
                </p>
              </div>
            </SheenCard>
          </div>
        </div>
      </div>
    </header>
  );
}
