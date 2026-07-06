'use client';

/**
 * TEMPORARY — dev-only concept route (sunshine-pop).
 * "Your mailroom, live" — the system on real product content:
 * KPI cards that count up and tilt toward the cursor (shadow shifts
 * opposite), campaign cards with sliding striped progress, a tracking
 * feed whose rows nudge with a shadow pop, and thunk toggles.
 */

import * as React from 'react';
import { motion, useReducedMotion } from 'motion/react';
import { Pill, PopToggle, SectionHead, Reveal, STATUS_TONE } from './kit';
import { TiltCard } from './tilt-card';
import { CountUp } from './count-up';
import { CAMPAIGNS, STATS, TRACKING } from './data';
import { INSTANT } from './tokens';
import base from './pop.module.css';
import sx from './sections.module.css';

function StatCards() {
  return (
    <div className={sx.statGrid}>
      {STATS.map((stat, i) => (
        <Reveal key={stat.label} delay={i * 0.07} rotate={i % 2 === 0 ? -1 : 1}>
          <TiltCard className={sx.statCard} maxTilt={6} restShadow={7}>
            <div className={sx.statLabel}>{stat.label}</div>
            <div className={`${base.display} ${sx.statValue}`}>
              <CountUp value={stat.value} decimals={stat.decimals} suffix={stat.suffix} />
            </div>
            <span className={sx.statDelta}>{stat.delta}</span>
          </TiltCard>
        </Reveal>
      ))}
    </div>
  );
}

function ProgressBar({ progress, label }: { progress: number; label: string }) {
  const reduce = useReducedMotion();
  return (
    <div
      className={sx.progressShell}
      role='progressbar'
      aria-valuenow={progress}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={`${label} progress`}
    >
      <motion.div
        className={sx.progressFill}
        initial={reduce ? false : { x: '-100%' }}
        whileInView={{ x: `-${100 - progress}%` }}
        viewport={{ once: true, margin: '-40px' }}
        transition={reduce ? INSTANT : { type: 'spring', stiffness: 60, damping: 18, delay: 0.15 }}
      />
    </div>
  );
}

function CampaignCards() {
  return (
    <div className={sx.campaignStack}>
      {CAMPAIGNS.map((c, i) => (
        <Reveal key={c.name} delay={i * 0.08}>
          <TiltCard className={sx.campaignCard} maxTilt={3.5} restShadow={7}>
            <div className={sx.campaignTop}>
              <span className={sx.campaignName}>{c.name}</span>
              <Pill tone='outline'>{c.format}</Pill>
              <Pill tone={STATUS_TONE[c.status] ?? 'outline'}>{c.status}</Pill>
            </div>
            <ProgressBar progress={c.progress} label={c.name} />
            <div className={sx.campaignMeta}>
              <span>{c.recipients.toLocaleString('en-US')} recipients</span>
              <span>{c.dateLabel}</span>
              <span>{c.progress}% through pipeline</span>
            </div>
          </TiltCard>
        </Reveal>
      ))}
    </div>
  );
}

function TrackingFeed() {
  const reduce = useReducedMotion();
  return (
    <div className={sx.trackCard}>
      <h3 className={sx.trackTitle}>Tracking feed — today</h3>
      {TRACKING.map((event) => (
        <div key={event.title} className={sx.trackRow} tabIndex={0}>
          <motion.span
            className={sx.trackDot}
            style={event.hot ? { background: 'var(--coral)' } : undefined}
            animate={
              event.hot && !reduce ? { scale: [1, 1.35, 1], rotate: [0, 45, 0] } : undefined
            }
            transition={{ duration: 1.6, repeat: Infinity, ease: 'easeInOut' }}
            aria-hidden='true'
          />
          <span className={sx.trackEvent}>
            {event.title}
            <span className={sx.trackMeta}>{event.meta}</span>
          </span>
          <span className={sx.trackTime}>{event.time}</span>
        </div>
      ))}
    </div>
  );
}

function MailroomControls() {
  return (
    <div className={sx.controlsCard}>
      <h3 className={sx.controlsTitle}>Mailroom controls</h3>
      <p className={sx.controlsNote}>Flip one — the knob lands with a thunk.</p>
      <PopToggle label='Auto-approve proofs' defaultOn />
      <PopToggle label='USPS scan alerts' defaultOn />
      <PopToggle label='Pause all campaigns' />
    </div>
  );
}

export function ProductStrip() {
  return (
    <section className={sx.section} aria-label='Product overview with sample data'>
      <SectionHead
        index='01'
        title='Your mailroom, live.'
        note='Campaigns, production, and USPS scans in one place — sample data shown. Everything here answers your cursor: cards tilt, rows nudge, knobs thunk.'
      />
      <StatCards />
      <div className={sx.stripGrid}>
        <CampaignCards />
        <div className={sx.rightCol}>
          <Reveal delay={0.1}>
            <TrackingFeed />
          </Reveal>
          <Reveal delay={0.18}>
            <MailroomControls />
          </Reveal>
        </div>
      </div>
    </section>
  );
}
