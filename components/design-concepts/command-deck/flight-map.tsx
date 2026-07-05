/**
 * Command Deck — signature interactive moment.
 *
 * Wraps the r3f scene in the shared DynamicCanvas helper and layers a real
 * HUD on top: aggregate fleet stats, a status legend, and a detail panel
 * that fills in when an operator clicks a blip. This is meant to work the
 * way an actual "mail in flight" tracking view would — the 3D map drives
 * a 2D data panel, not the other way around.
 */
'use client';

import * as React from 'react';
import dynamic from 'next/dynamic';
import { DynamicCanvas } from '@/components/design-concepts/dynamic-canvas';
import { HUB, MAIL_FLIGHTS, STATUS_COLORS, STATUS_LABELS, type MailPieceStatus } from './mail-flight-data';
import { PLANE_WIDTH, PLANE_DEPTH, projectLonLat } from './us-outline-data';

// scene.tsx (and everything it imports — three, @react-three/fiber, drei)
// must never load in the SSR bundle: merely *importing* @react-three/fiber
// on the server throws (it touches browser-only React internals at module
// eval time). A static import here would drag that whole graph into the
// server bundle even though DynamicCanvas never renders it there. Loading
// it through next/dynamic(ssr:false) keeps it client-only.
const CommandDeckScene = dynamic(
  () => import('./scene').then((mod) => mod.CommandDeckScene),
  { ssr: false }
);

const HUB_POSITION: [number, number] = projectLonLat(HUB.lon, HUB.lat);

function toPercent(position: [number, number]): { left: string; top: string } {
  const [x, z] = position;
  const left = (x / PLANE_WIDTH + 0.5) * 100;
  const top = (z / PLANE_DEPTH + 0.5) * 100;
  return { left: `${left}%`, top: `${top}%` };
}

function StaticFallback() {
  const hubPct = toPercent(HUB_POSITION);
  return (
    <div className="cd-map-fallback" aria-hidden="true">
      <div className="cd-map-fallback-grid" />
      {MAIL_FLIGHTS.map((record) => {
        const [x, z] = projectLonLat(record.lon, record.lat);
        const pct = toPercent([x, z]);
        return (
          <span
            key={record.id}
            className="cd-map-fallback-dot"
            style={{ left: pct.left, top: pct.top, background: STATUS_COLORS[record.status] }}
          />
        );
      })}
      <span className="cd-map-fallback-hub" style={{ left: hubPct.left, top: hubPct.top }} />
    </div>
  );
}

const STATUS_ORDER: MailPieceStatus[] = ['in-transit', 'processing', 'delayed', 'delivered'];

export function FlightMap() {
  const [selectedId, setSelectedId] = React.useState<string | null>(MAIL_FLIGHTS[0]?.id ?? null);

  const selected = React.useMemo(
    () => MAIL_FLIGHTS.find((record) => record.id === selectedId) ?? null,
    [selectedId]
  );

  const inTransitPieces = React.useMemo(
    () =>
      MAIL_FLIGHTS.filter((r) => r.status === 'in-transit').reduce((sum, r) => sum + r.pieces, 0),
    []
  );
  const deliveredCount = React.useMemo(
    () => MAIL_FLIGHTS.filter((r) => r.status === 'delivered').length,
    []
  );

  return (
    <div className="cd-map-shell">
      <DynamicCanvas className="cd-map-canvas" fallback={<StaticFallback />}>
        <CommandDeckScene selectedId={selectedId} onSelect={setSelectedId} />
      </DynamicCanvas>

      <div className="cd-hud">
        <div className="cd-hud-top">
          <div className="cd-hud-badge">
            <span className="cd-live-dot" />
            LIVE — MAIL IN FLIGHT
          </div>
          <div className="cd-hud-stats">
            <div className="cd-hud-stat">
              <span className="cd-hud-stat-value">{inTransitPieces.toLocaleString()}</span>
              <span className="cd-hud-stat-label">pieces in transit</span>
            </div>
            <div className="cd-hud-stat">
              <span className="cd-hud-stat-value">{MAIL_FLIGHTS.length}</span>
              <span className="cd-hud-stat-label">active campaigns</span>
            </div>
            <div className="cd-hud-stat">
              <span className="cd-hud-stat-value">{deliveredCount}</span>
              <span className="cd-hud-stat-label">delivered today</span>
            </div>
          </div>
        </div>

        <div className="cd-hud-legend">
          <span className="cd-hud-legend-title">{HUB.name} — {HUB.label}</span>
          <div className="cd-hud-legend-keys">
            {STATUS_ORDER.map((status) => (
              <span key={status} className="cd-hud-legend-key">
                <span className="cd-hud-legend-swatch" style={{ background: STATUS_COLORS[status] }} />
                {STATUS_LABELS[status]}
              </span>
            ))}
          </div>
        </div>

        <div className="cd-hud-detail">
          {selected ? (
            <>
              <div className="cd-hud-detail-header">
                <span className="cd-hud-detail-eyebrow">SELECTED FLIGHT</span>
                <span
                  className="cd-hud-detail-status"
                  style={{ color: STATUS_COLORS[selected.status] }}
                >
                  {STATUS_LABELS[selected.status]}
                </span>
              </div>
              <p className="cd-hud-detail-campaign">{selected.campaign}</p>
              <dl className="cd-hud-detail-grid">
                <div>
                  <dt>Destination</dt>
                  <dd>{selected.destCity}, {selected.destState}</dd>
                </div>
                <div>
                  <dt>Pieces</dt>
                  <dd>{selected.pieces.toLocaleString()}</dd>
                </div>
                <div>
                  <dt>Carrier</dt>
                  <dd>{selected.carrier}</dd>
                </div>
                <div>
                  <dt>Status</dt>
                  <dd>{selected.etaLabel}</dd>
                </div>
              </dl>
            </>
          ) : (
            <p className="cd-hud-detail-empty">Click a blip on the map to inspect a flight.</p>
          )}
        </div>
      </div>
    </div>
  );
}
