'use client';

/**
 * TEMPORARY — dev-only concept route ("golden-standard"), not shipping UI.
 * Product-proof strip: KPI cards with count-up gold numerals + draw-on
 * sparklines, then a tab bar whose gold pill slides between Campaigns /
 * Orders / Tracking panels (motion layoutId — transform-only animation).
 */

import * as React from 'react';
import { motion } from 'motion/react';

import { STATS } from './sample-data';
import { CountUp } from './count-up';
import { Spark } from './spark';
import { Reveal } from './reveal';
import { TiltCard } from './tilt-card';
import { CampaignTable, OrdersPanel, TrackingPanel } from './panels';
import { useGsReducedMotion } from './use-reduced-motion';
import tokens from './gs-tokens.module.css';
import product from './gs-product.module.css';

export function StatRow() {
  return (
    <div className={product.statRow}>
      {STATS.map((stat, index) => (
        <Reveal key={stat.label} delay={index * 0.09}>
          <TiltCard maxTilt={5}>
            <div className={product.statCard}>
              <p className={product.statLabel}>{stat.label}</p>
              <div className={product.statValueRow}>
                <CountUp
                  value={stat.value}
                  decimals={stat.decimals}
                  prefix={stat.prefix}
                  suffix={stat.suffix}
                  className={`${product.statValue} ${tokens.goldNumeral}`}
                />
                <span className={product.statDelta}>{stat.delta}</span>
              </div>
              <div className={product.statFoot}>
                <span className={product.statHint}>{stat.hint}</span>
                <Spark id={`gs-spark-${index}`} points={stat.spark} />
              </div>
            </div>
          </TiltCard>
        </Reveal>
      ))}
    </div>
  );
}

type TabId = 'campaigns' | 'orders' | 'tracking';

const TABS: readonly { id: TabId; label: string; count?: string }[] = [
  { id: 'campaigns', label: 'Campaigns', count: '6' },
  { id: 'orders', label: 'Orders', count: '4' },
  { id: 'tracking', label: 'Tracking' },
];

export function ProductTabs() {
  const [tab, setTab] = React.useState<TabId>('campaigns');
  const reduced = useGsReducedMotion();

  return (
    <div>
      <div className={product.tabBar} role="tablist" aria-label="Product views">
        {TABS.map((item) => {
          const active = item.id === tab;
          return (
            <button
              key={item.id}
              type="button"
              role="tab"
              aria-selected={active}
              className={active ? product.tabActive : product.tab}
              onClick={() => setTab(item.id)}
            >
              {active &&
                (reduced ? (
                  <span className={product.tabPill} aria-hidden />
                ) : (
                  <motion.span
                    layoutId="gs-tab-pill"
                    className={product.tabPill}
                    aria-hidden
                    transition={{
                      type: 'spring',
                      stiffness: 420,
                      damping: 34,
                    }}
                  />
                ))}
              <span className={product.tabLabel}>{item.label}</span>
              {item.count ? (
                <span className={product.tabCount}>{item.count}</span>
              ) : null}
            </button>
          );
        })}
      </div>

      <div className={product.panelZone}>
        {reduced ? (
          <PanelFor tab={tab} />
        ) : (
          <motion.div
            key={tab}
            initial={{ opacity: 0, y: 12 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.35, ease: [0.22, 0.68, 0.36, 1] }}
          >
            <PanelFor tab={tab} />
          </motion.div>
        )}
      </div>
    </div>
  );
}

function PanelFor({ tab }: { tab: TabId }) {
  if (tab === 'campaigns') return <CampaignTable />;
  if (tab === 'orders') return <OrdersPanel />;
  return (
    <div className={product.panelGrid}>
      <TrackingPanel />
      <OrdersMini />
    </div>
  );
}

/** Compact sibling card for the tracking tab — keeps the grid honest. */
function OrdersMini() {
  return <OrdersPanel />;
}
