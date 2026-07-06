/**
 * TEMPORARY — dev-only concept route ("golden-hour"), not shipping UI.
 * Style tile: brand-gold swatches, type scale, button/control specimens,
 * and the system's four rules. The dense table + stat row live in the
 * product section above — same tokens, proving dashboard fitness.
 */

import * as React from 'react';

import { SheenCard } from './sheen-card';
import tokens from './gh-tokens.module.css';
import styles from './gh-styletile.module.css';

interface Swatch {
  name: string;
  hex: string;
  role: string;
  fill: string;
}

const SWATCHES: readonly Swatch[] = [
  { name: 'Logo Gold', hex: '#FBD364', role: 'sheens, glows, light', fill: '#fbd364' },
  { name: 'Hover Gold', hex: '#F6CF62', role: 'hover wash', fill: '#f6cf62' },
  { name: 'Sun 400', hex: '#FACC15', role: 'data-viz accent', fill: '#facc15' },
  { name: 'CTA Gold', hex: '#E0B431', role: 'gilded edges, focus', fill: '#e0b431' },
  { name: 'Deep Gold', hex: '#EAB308', role: 'gradients, charts', fill: '#eab308' },
  { name: 'Ink', hex: '#221D12', role: 'primary actions, headlines', fill: '#221d12' },
  { name: 'Ink Soft', hex: '#4A4437', role: 'body text', fill: '#4a4437' },
  { name: 'Muted', hex: '#7D7466', role: 'captions, hints', fill: '#7d7466' },
  { name: 'Ground', hex: '#FAF7F2', role: 'page — warm daylight', fill: '#faf7f2' },
  { name: 'Glass', hex: '#FFF · 74%', role: 'cards + blur', fill: 'rgba(255,255,255,0.74)' },
];

const PRINCIPLES: readonly { title: string; body: string }[] = [
  {
    title: 'Gold is light, not paint.',
    body: 'The brand yellow appears as sheens, halos, gilded 1px edges, and gradient light — never as a flat button fill.',
  },
  {
    title: 'Warm neutral ground.',
    body: 'The page is daylight-warm white (#FAF7F2), not pale yellow. Color temperature does the warmth, not pigment.',
  },
  {
    title: 'Glass elevation.',
    body: 'Translucent white surfaces, restrained blur, 1px translucent borders, large radii, soft gold-tinted shadows.',
  },
  {
    title: 'Calm, settling motion.',
    body: 'Springs and slow ambient drift; light follows the cursor. Everything settles — and goes fully static under reduced motion.',
  },
];

export function StyleTile() {
  return (
    <div className={styles.tileGrid}>
      <SheenCard className={styles.tileSwatches}>
        <p className={styles.tileLabel}>Swatches — the gold family &amp; ground</p>
        <div className={styles.swatchGrid}>
          {SWATCHES.map((swatch) => (
            <div key={swatch.name} className={styles.swatch}>
              <div
                className={styles.swatchChip}
                style={{ background: swatch.fill }}
              />
              <div className={styles.swatchMeta}>
                <span className={styles.swatchName}>{swatch.name}</span>
                <span className={styles.swatchHex}>{swatch.hex}</span>
                <span className={styles.swatchRole}>{swatch.role}</span>
              </div>
            </div>
          ))}
        </div>
      </SheenCard>

      <SheenCard className={styles.tileType}>
        <p className={styles.tileLabel}>Type scale — Onest · Albert Sans</p>
        <div className={styles.typeRow}>
          <span className={styles.typeMeta}>Display · Onest 600 · −3.5%</span>
          <div className={styles.typeDisplay}>In its best light</div>
        </div>
        <div className={styles.typeRow}>
          <span className={styles.typeMeta}>Heading · Onest 600 · −2%</span>
          <div className={styles.typeH2}>Campaign performance</div>
        </div>
        <div className={styles.typeRow}>
          <span className={styles.typeMeta}>Body · Albert Sans 400 · 16/26</span>
          <p className={styles.typeBody}>
            Upload a list, personalize every letter, and follow each piece to
            the doorstep.
          </p>
        </div>
        <div className={styles.typeRow}>
          <span className={styles.typeMeta}>Caption · Albert Sans 600</span>
          <span className={styles.typeCaption}>Response rate · 90 days</span>
        </div>
      </SheenCard>

      <SheenCard className={styles.tileButtons}>
        <p className={styles.tileLabel}>Actions &amp; controls</p>
        <div className={styles.specimenRow}>
          <button type="button" className={tokens.btnPrimary}>
            Start a campaign
          </button>
          <button type="button" className={tokens.btnQuiet}>
            View proofs
          </button>
          <p className={styles.specimenNote}>
            Ink primary — golden light sweeps across on hover. Quiet secondary
            — warm wash, gilded border. Never a flat yellow fill.
          </p>
        </div>
        <div className={styles.specimenRow}>
          <input
            className={styles.inputSpecimen}
            type="text"
            placeholder="Search campaigns, orders, lists…"
            aria-label="Search specimen"
          />
          <p className={styles.specimenNote}>
            Focus state: gilded 1px edge + a soft gold halo. Tab to it.
          </p>
        </div>
      </SheenCard>

      <SheenCard className={styles.tilePrinciples}>
        <p className={styles.tileLabel}>System rules</p>
        <ol className={styles.principles}>
          {PRINCIPLES.map((principle, index) => (
            <li key={principle.title} className={styles.principle}>
              <span className={styles.principleIndex}>
                {String(index + 1).padStart(2, '0')}
              </span>
              <span>
                <strong>{principle.title}</strong> {principle.body}
              </span>
            </li>
          ))}
        </ol>
      </SheenCard>
    </div>
  );
}
