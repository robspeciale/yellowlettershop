/**
 * Command Deck — secondary ops panels row.
 *
 * Reuses the same MAIL_FLIGHTS dataset the map renders (campaign queue is
 * literally the first N flight records) so the "many campaigns at once"
 * density on this dashboard isn't disconnected demo data from the map above
 * it — it's the same operational picture from a different angle.
 */
'use client';

import { MAIL_FLIGHTS, STATUS_COLORS, STATUS_LABELS } from './mail-flight-data';

const FULFILLMENT_GAUGES = [
  { label: 'Print Queue', percent: 62 },
  { label: 'Insertion & Match', percent: 88 },
  { label: 'Postal Induction', percent: 41 },
  { label: 'USPS Acceptance Scan', percent: 97 },
];

type AlertSeverity = 'info' | 'warning' | 'critical';

const SEVERITY_COLOR: Record<AlertSeverity, string> = {
  info: '#2fe6c4',
  warning: '#ffb13b',
  critical: '#ff5c5c',
};

const ALERTS: Array<{ message: string; time: string; severity: AlertSeverity }> = [
  {
    message: 'FSBO Conversion — West Loop delayed by weather hold at Chicago sort facility',
    time: '14m ago',
    severity: 'warning',
  },
  {
    message: 'Print queue backlog on Expired Listings — Farm 14C exceeds 2h SLA',
    time: '41m ago',
    severity: 'critical',
  },
  {
    message: 'Investor Cash Offer Blast cleared USPS induction — Las Vegas, NV',
    time: '58m ago',
    severity: 'info',
  },
  {
    message: 'New Movers Welcome Kit accepted at Seattle, WA facility',
    time: '2h ago',
    severity: 'info',
  },
];

export function OpsGrid() {
  const queue = MAIL_FLIGHTS.slice(0, 6);

  return (
    <div className="cd-ops-grid">
      <div className="cd-panel">
        <div className="cd-panel-header">
          <span>Campaign Queue</span>
          <span className="cd-mono">{queue.length} active</span>
        </div>
        <div className="cd-panel-body">
          {queue.map((record) => (
            <div className="cd-queue-row" key={record.id}>
              <span className="cd-queue-name">{record.campaign}</span>
              <span className="cd-queue-pieces">{record.pieces.toLocaleString()}</span>
              <span
                className="cd-chip"
                style={{
                  color: STATUS_COLORS[record.status],
                  border: `1px solid ${STATUS_COLORS[record.status]}55`,
                }}
              >
                {STATUS_LABELS[record.status]}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="cd-panel">
        <div className="cd-panel-header">
          <span>Fulfillment Pipeline</span>
          <span className="cd-mono">Kansas City Hub</span>
        </div>
        <div className="cd-panel-body">
          {FULFILLMENT_GAUGES.map((gauge) => (
            <div className="cd-gauge" key={gauge.label}>
              <div className="cd-gauge-label">
                <span>{gauge.label}</span>
                <span className="cd-mono">{gauge.percent}%</span>
              </div>
              <div className="cd-gauge-track">
                <div className="cd-gauge-fill" style={{ width: `${gauge.percent}%` }} />
              </div>
            </div>
          ))}
        </div>
      </div>

      <div className="cd-panel">
        <div className="cd-panel-header">
          <span>Alerts</span>
          <span className="cd-mono">{ALERTS.length} open</span>
        </div>
        <div className="cd-panel-body">
          {ALERTS.map((alert) => (
            <div className="cd-alert-row" key={alert.message}>
              <span className="cd-alert-dot" style={{ background: SEVERITY_COLOR[alert.severity] }} />
              <span className="cd-alert-message">{alert.message}</span>
              <span className="cd-alert-time">{alert.time}</span>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
