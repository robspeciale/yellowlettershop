'use client';

// TEMPORARY — dev-only concept route (round 3, "signal-press").
// Product-proof strip: odometer KPI tiles, a tabbed press-floor panel
// (campaigns / dispatch log) with a sliding yellow tab indicator and
// springy filter chips, plus a tracking-number lookup with a designed
// focus state. Sections reveal with staggered whileInView choreography.

import * as React from 'react';
import { AnimatePresence, motion, useReducedMotion } from 'motion/react';
import { GridLines } from './grid-lines';
import { Odometer } from './odometer';
import { SectionTag } from './marks';
import { CampaignTable, DispatchList } from './ops-tables';
import { KPI_STATS } from './sample-data';
import type { PressStatus } from './sample-data';
import tokens from './tokens.module.css';
import styles from './ops-strip.module.css';

type TabId = 'campaigns' | 'dispatch';
type Filter = 'all' | PressStatus;

const TABS: { id: TabId; label: string }[] = [
  { id: 'campaigns', label: 'Campaigns' },
  { id: 'dispatch', label: 'Dispatch log' },
];

const FILTERS: { id: Filter; label: string }[] = [
  { id: 'all', label: 'All' },
  { id: 'press', label: 'On press' },
  { id: 'transit', label: 'In transit' },
  { id: 'proof', label: 'Proof' },
];

const VIEWPORT = { once: true, margin: '-80px 0px' } as const;
const EASE: [number, number, number, number] = [0.65, 0, 0.15, 1];

export function OpsStrip() {
  const reduced = useReducedMotion() ?? false;
  const [tab, setTab] = React.useState<TabId>('campaigns');
  const [filter, setFilter] = React.useState<Filter>('all');
  const [query, setQuery] = React.useState('');
  const [scan, setScan] = React.useState<string | null>(null);

  const rise = (delay: number) => ({
    initial: reduced ? undefined : { opacity: 0, y: 26 },
    whileInView: reduced ? undefined : { opacity: 1, y: 0 },
    viewport: VIEWPORT,
    transition: { duration: 0.5, delay, ease: EASE },
  });

  const onTrack = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const id = query.trim().length > 0 ? query.trim().toUpperCase() : 'YLS-88214-TPA';
    setScan(`${id} — INDUCTION SCAN · TAMPA NDC · 07/05 09:41 · IN TRANSIT`);
  };

  return (
    <section id='operations' className={`${tokens.frame} ${styles.section}`}>
      <GridLines />
      <div className={tokens.grid12}>
        <motion.header className={styles.head} {...rise(0)}>
          <SectionTag index='02' label='OPERATIONS' />
          <h2 className={styles.title}>The press floor, live.</h2>
          <p className={styles.lede}>
            Every campaign is a numbered press run — proofed, validated, and
            scanned through the postal stream. White carries the data; yellow
            marks what moves.
          </p>
        </motion.header>

        <div className={styles.kpiRow}>
          {KPI_STATS.map((stat, i) => (
            <motion.article key={stat.label} className={styles.kpi} {...rise(0.08 * i)}>
              <span className={styles.kpiLabel}>{stat.label}</span>
              <Odometer value={stat.value} suffix={stat.suffix} className={styles.kpiValue} />
              <span className={styles.kpiNote}>{stat.note}</span>
            </motion.article>
          ))}
        </div>

        <motion.div className={styles.panel} {...rise(0.1)}>
          <div className={styles.panelBar}>
            <div className={styles.tabs} role='tablist' aria-label='Press floor views'>
              {TABS.map((entry) => (
                <button
                  key={entry.id}
                  type='button'
                  role='tab'
                  aria-selected={tab === entry.id}
                  className={styles.tab}
                  data-active={tab === entry.id || undefined}
                  onClick={() => setTab(entry.id)}
                >
                  {entry.label}
                  {tab === entry.id && (
                    <motion.span
                      layoutId='press-tab-indicator'
                      className={styles.tabIndicator}
                      transition={
                        reduced
                          ? { duration: 0 }
                          : { type: 'spring', stiffness: 500, damping: 40 }
                      }
                    />
                  )}
                </button>
              ))}
            </div>

            {tab === 'campaigns' && (
              <div className={styles.chips}>
                {FILTERS.map((entry) => (
                  <motion.button
                    key={entry.id}
                    type='button'
                    className={styles.chip}
                    data-active={filter === entry.id || undefined}
                    aria-pressed={filter === entry.id}
                    onClick={() => setFilter(entry.id)}
                    whileTap={reduced ? undefined : { scale: 0.92 }}
                    transition={{ type: 'spring', stiffness: 600, damping: 20 }}
                  >
                    <i aria-hidden='true' />
                    {entry.label}
                  </motion.button>
                ))}
              </div>
            )}
          </div>

          <div className={styles.panelBody}>
            <AnimatePresence mode='wait' initial={false}>
              <motion.div
                key={tab + filter}
                initial={reduced ? false : { opacity: 0, y: 14 }}
                animate={{ opacity: 1, y: 0 }}
                exit={reduced ? undefined : { opacity: 0, y: -10 }}
                transition={{ duration: 0.24, ease: [0.65, 0, 0.15, 1] }}
              >
                {tab === 'campaigns' ? (
                  <CampaignTable filter={filter} />
                ) : (
                  <DispatchList />
                )}
              </motion.div>
            </AnimatePresence>
          </div>

          <form className={styles.trackRow} onSubmit={onTrack}>
            <label className={styles.trackLabel} htmlFor='press-track-input'>
              Track a piece
            </label>
            <span className={styles.trackField}>
              <input
                id='press-track-input'
                className={styles.trackInput}
                placeholder='YLS-88214-TPA'
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                spellCheck={false}
                autoComplete='off'
              />
              <i className={styles.trackUnderline} aria-hidden='true' />
            </span>
            <button type='submit' className={tokens.btnInk}>
              Track
            </button>
            <AnimatePresence>
              {scan && (
                <motion.span
                  key={scan}
                  role='status'
                  className={styles.scanLine}
                  initial={reduced ? false : { opacity: 0, x: -14 }}
                  animate={{ opacity: 1, x: 0 }}
                  exit={{ opacity: 0 }}
                  transition={{ type: 'spring', stiffness: 420, damping: 30 }}
                >
                  {scan}
                </motion.span>
              )}
            </AnimatePresence>
          </form>
        </motion.div>
      </div>
    </section>
  );
}
