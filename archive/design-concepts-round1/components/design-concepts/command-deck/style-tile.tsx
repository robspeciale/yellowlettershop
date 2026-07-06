/**
 * Command Deck — style-tile: the raw design-system primitives
 * (buttons, cards, type scale, color swatches, motion samples) so the
 * direction can be judged on its fundamentals, not just the hero moment.
 */
'use client';

import type { CSSProperties } from 'react';

const SWATCHES: Array<{ hex: string; role: string }> = [
  { hex: '#05070a', role: 'Void (bg)' },
  { hex: '#0b0f14', role: 'Panel' },
  { hex: '#10161d', role: 'Panel Raised' },
  { hex: '#ffb13b', role: 'Amber (primary)' },
  { hex: '#2fe6c4', role: 'Teal (telemetry)' },
  { hex: '#ff5c5c', role: 'Red (alert)' },
  { hex: '#8f7dff', role: 'Violet (tertiary)' },
  { hex: '#94a1ac', role: 'Text Mid' },
];

const TYPE_SCALE: Array<{ tag: string; sampleClass: string; sampleStyle: CSSProperties; text: string }> = [
  {
    tag: 'Display',
    sampleClass: 'cd-mono',
    sampleStyle: { fontSize: '2.4rem', fontWeight: 700 },
    text: 'Command Deck',
  },
  {
    tag: 'H1 / Mono',
    sampleClass: 'cd-mono',
    sampleStyle: { fontSize: '1.4rem', fontWeight: 700 },
    text: 'Fulfillment Pipeline',
  },
  {
    tag: 'Label',
    sampleClass: 'cd-mono',
    sampleStyle: { fontSize: '0.75rem', letterSpacing: '0.16em', textTransform: 'uppercase', color: 'var(--cd-teal)' },
    text: 'Live — Mail In Flight',
  },
  {
    tag: 'Body',
    sampleClass: '',
    sampleStyle: { fontSize: '1rem', lineHeight: 1.6 },
    text: 'A precision instrument for agencies running many campaigns at once.',
  },
  {
    tag: 'Data',
    sampleClass: 'cd-mono',
    sampleStyle: { fontSize: '0.95rem', fontVariantNumeric: 'tabular-nums' },
    text: '24,850 pieces · ETA 2d',
  },
];

export function StyleTile() {
  return (
    <>
      <div className="cd-styletile-group">
        <div className="cd-eyebrow cd-styletile-label">Buttons</div>
        <div className="cd-btn-row">
          <button type="button" className="cd-btn cd-btn--primary">Launch Campaign</button>
          <button type="button" className="cd-btn cd-btn--secondary">View Tracking</button>
          <button type="button" className="cd-btn cd-btn--ghost">Export Log</button>
          <button type="button" className="cd-btn cd-btn--danger">Halt Batch</button>
        </div>
      </div>

      <div className="cd-styletile-group">
        <div className="cd-eyebrow cd-styletile-label">Cards</div>
        <div className="cd-card-row">
          <div className="cd-demo-card">
            <div className="cd-demo-card-icon">01</div>
            <p className="cd-demo-card-title">Design Canvas</p>
            <p className="cd-demo-card-desc">Personalize a template and stage it for the next print run.</p>
          </div>
          <div className="cd-demo-card cd-demo-card--raised">
            <div className="cd-demo-card-icon">02</div>
            <p className="cd-demo-card-title">List Builder</p>
            <p className="cd-demo-card-desc">Filter a farm by demographics before it enters the queue.</p>
          </div>
          <div className="cd-demo-card">
            <div className="cd-demo-card-icon">03</div>
            <p className="cd-demo-card-title">Mail Tracking</p>
            <p className="cd-demo-card-desc">Watch every batch move from press to mailbox in real time.</p>
          </div>
        </div>
      </div>

      <div className="cd-styletile-group">
        <div className="cd-eyebrow cd-styletile-label">Type Scale</div>
        {TYPE_SCALE.map((row) => (
          <div className="cd-type-row" key={row.tag}>
            <span className="cd-type-tag">{row.tag}</span>
            <span className={row.sampleClass} style={row.sampleStyle}>
              {row.text}
            </span>
          </div>
        ))}
      </div>

      <div className="cd-styletile-group">
        <div className="cd-eyebrow cd-styletile-label">Color</div>
        <div className="cd-swatch-grid">
          {SWATCHES.map((swatch) => (
            <div className="cd-swatch" key={swatch.hex}>
              <div className="cd-swatch-block" style={{ background: swatch.hex }} />
              <span className="cd-swatch-hex">{swatch.hex}</span>
              <span className="cd-swatch-role">{swatch.role}</span>
            </div>
          ))}
        </div>
      </div>

      <div className="cd-styletile-group">
        <div className="cd-eyebrow cd-styletile-label">Motion</div>
        <div className="cd-motion-row">
          <div className="cd-motion-demo">
            <div className="cd-motion-pulse" />
            Blip pulse — 2s ease
          </div>
          <div className="cd-motion-demo">
            <div className="cd-motion-scan" />
            HUD scan — 2.6s linear
          </div>
          <div className="cd-demo-card" style={{ width: '9.5rem', fontSize: '0.72rem', textAlign: 'center' }}>
            Hover-lift — 240ms snap
          </div>
        </div>
      </div>
    </>
  );
}
