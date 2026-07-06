'use client';

/**
 * TEMPORARY — dev-only concept route (sunshine-brutalist).
 * "Your mailroom, live" — the system on real product content:
 * stats, campaign cards, and a USPS tracking feed.
 */

import * as React from 'react';
import { TiltCard, Pill, SectionHead, STATUS_TONE } from './brut-kit';
import { CAMPAIGNS, STATS, TRACKING } from './data';
import base from './sunshine.module.css';
import sx from './sections.module.css';

function StatCards() {
  return (
    <div className={sx.statGrid}>
      {STATS.map((stat, i) => (
        <TiltCard key={stat.label} className={sx.statCard} tilt={i % 2 === 0 ? -1.4 : 1.4}>
          <div className={sx.statLabel}>{stat.label}</div>
          <div className={`${base.display} ${sx.statValue}`}>{stat.value}</div>
          <span className={sx.statDelta}>{stat.delta}</span>
        </TiltCard>
      ))}
    </div>
  );
}

function CampaignCards() {
  return (
    <div className={sx.campaignStack}>
      {CAMPAIGNS.map((c) => (
        <TiltCard key={c.name} className={sx.campaignCard} tilt={c.tiltDeg}>
          <div className={sx.campaignTop}>
            <span className={sx.campaignName}>{c.name}</span>
            <Pill tone='outline'>{c.format}</Pill>
            <Pill tone={STATUS_TONE[c.status] ?? 'outline'}>{c.status}</Pill>
          </div>
          <div
            className={sx.progressShell}
            role='progressbar'
            aria-valuenow={c.progress}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label={`${c.name} progress`}
          >
            <div className={sx.progressFill} style={{ width: `${c.progress}%` }} />
          </div>
          <div className={sx.campaignMeta}>
            <span>{c.recipients.toLocaleString('en-US')} recipients</span>
            <span>{c.dateLabel}</span>
            <span>{c.progress}% through pipeline</span>
          </div>
        </TiltCard>
      ))}
    </div>
  );
}

function TrackingFeed() {
  return (
    <div className={sx.trackCard}>
      <h3 className={sx.trackTitle}>Tracking feed — today</h3>
      {TRACKING.map((event) => (
        <div key={event.title} className={sx.trackRow}>
          <span
            className={sx.trackDot}
            style={event.hot ? { background: 'var(--yl-400)' } : undefined}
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

export function ProductStrip() {
  return (
    <section className={sx.section} aria-label='Product overview with sample data'>
      <SectionHead
        index='01'
        title='Your mailroom, live.'
        note='Campaigns, production, and USPS scans in one place — sample data shown, styled loud where it sells and quiet where it works.'
      />
      <StatCards />
      <div className={sx.stripGrid}>
        <CampaignCards />
        <TrackingFeed />
      </div>
    </section>
  );
}
