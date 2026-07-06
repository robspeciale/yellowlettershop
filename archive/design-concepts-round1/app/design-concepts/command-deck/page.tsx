/**
 * TEMPORARY — dev-only UI concept exploration route.
 * Not linked from production navigation; safe to delete once the
 * new-UI concept review is complete.
 *
 * "Command Deck": a precision ops-tool aesthetic for the agency/marketer
 * running many campaigns at once. Dark-native, monospace-forward, built
 * to be scanned at a glance rather than read line by line.
 */
'use client';

import * as React from 'react';
import { Martian_Mono, Hanken_Grotesk } from 'next/font/google';
import './command-deck-tokens.css';
import './command-deck-hud.css';
import './command-deck-ops.css';
import './command-deck-styletile.css';
import { FlightMap } from '@/components/design-concepts/command-deck/flight-map';
import { OpsGrid } from '@/components/design-concepts/command-deck/ops-grid';
import { StyleTile } from '@/components/design-concepts/command-deck/style-tile';
import { MAIL_FLIGHTS } from '@/components/design-concepts/command-deck/mail-flight-data';

const martianMono = Martian_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '700'],
  variable: '--cd-font-mono',
});

const hankenGrotesk = Hanken_Grotesk({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--cd-font-sans',
});

const NAV_TABS = ['Overview', 'Campaigns', 'Tracking', 'Design', 'Team'];

function useConsoleClock() {
  const [time, setTime] = React.useState<string | null>(null);

  React.useEffect(() => {
    const update = () => setTime(new Date().toLocaleTimeString('en-US', { hour12: false }));
    update();
    const id = window.setInterval(update, 1000);
    return () => window.clearInterval(id);
  }, []);

  return time;
}

export default function CommandDeckPage() {
  const clock = useConsoleClock();
  const totalPieces = React.useMemo(
    () => MAIL_FLIGHTS.reduce((sum, record) => sum + record.pieces, 0),
    []
  );

  return (
    <div className={`cd-page ${martianMono.variable} ${hankenGrotesk.variable}`}>
      <header className="cd-topbar">
        <div className="cd-topbar-left">
          <span className="cd-link-dot" />
          <span>LINK: NOMINAL</span>
        </div>
        <nav className="cd-topbar-nav">
          {NAV_TABS.map((tab) => (
            <span key={tab} className={`cd-topbar-tab ${tab === 'Tracking' ? 'cd-topbar-tab--active' : ''}`}>
              {tab}
            </span>
          ))}
        </nav>
        <div className="cd-topbar-right">
          <span>OPERATOR: R.SPECIALE</span>
          <span className="cd-mono">{clock ?? '--:--:--'}</span>
        </div>
      </header>

      <section className="cd-hero">
        <div className="cd-eyebrow">New UI Exploration — Direction 01</div>
        <h1 className="cd-hero-title">
          MAIL OPS <span>COMMAND</span>
        </h1>
        <p className="cd-hero-subtitle">
          A precision instrument for agencies running dozens of direct-mail campaigns at once —
          dark-native, data-dense, and built to be read at a glance from across the room. Every
          panel below is real: the map tracks the same mock fulfillment data the queue and alerts
          reference.
        </p>
        <div className="cd-hero-meta">
          <div>
            <span className="cd-hero-stat-value">{MAIL_FLIGHTS.length}</span>
            <span className="cd-hero-stat-label">Active Campaigns</span>
          </div>
          <div>
            <span className="cd-hero-stat-value">{totalPieces.toLocaleString()}</span>
            <span className="cd-hero-stat-label">Total Pieces Tracked</span>
          </div>
          <div>
            <span className="cd-hero-stat-value">97.2%</span>
            <span className="cd-hero-stat-label">On-Time Delivery</span>
          </div>
          <div>
            <span className="cd-hero-stat-value">1</span>
            <span className="cd-hero-stat-label">Fulfillment Hub</span>
          </div>
        </div>
      </section>

      <section className="cd-section">
        <div className="cd-section-head">
          <div>
            <div className="cd-eyebrow">Signature Moment</div>
            <h2 className="cd-section-title">Live Mail Tracking</h2>
          </div>
          <p className="cd-section-note">
            Click a blip to inspect a flight. Move your cursor over the map for a subtle parallax
            tilt — the whole console leans with you.
          </p>
        </div>
        <div className="cd-panel cd-panel--map">
          <FlightMap />
        </div>
      </section>

      <section className="cd-section">
        <div className="cd-section-head">
          <div>
            <div className="cd-eyebrow">Operational Density</div>
            <h2 className="cd-section-title">Today&apos;s Ops</h2>
          </div>
        </div>
        <OpsGrid />
      </section>

      <section className="cd-section">
        <div className="cd-section-head">
          <div>
            <div className="cd-eyebrow">Style Tile</div>
            <h2 className="cd-section-title">Primitives</h2>
          </div>
        </div>
        <StyleTile />
      </section>

      <footer className="cd-footer">
        <span>Yellow Letter Shop — new-UI concept exploration, not production.</span>
        <span className="cd-footer-tag">DIRECTION 01 · COMMAND DECK</span>
      </footer>
    </div>
  );
}
