// TEMPORARY — new-ui-001 concept exploration ("generative-signal").
// The style tile: renders the concept's primitives (color swatches, type
// scale, buttons, a demo card) straight from tokens.ts so the reference
// stays truthful to what's actually declared in the CSS custom properties.

import { colorSwatches, typeScale } from './tokens';
import layoutStyles from '@/app/design-concepts/generative-signal/generative-signal.module.css';
import sectionStyles from '@/app/design-concepts/generative-signal/generative-signal-sections.module.css';

export function StyleTileSection() {
  return (
    <section className={layoutStyles.section}>
      <div className={layoutStyles.sectionInner}>
        <div className={layoutStyles.sectionHead}>
          <div>
            <span className={layoutStyles.sectionEyebrow}>Design system</span>
            <h2 className={layoutStyles.sectionHeading}>Style tile</h2>
          </div>
          <p className={layoutStyles.sectionNote}>
            Bricolage Grotesque for display, Instrument Sans for body copy,
            IBM Plex Mono for data — a closed palette, no brand yellow.
          </p>
        </div>

        <div className={sectionStyles.swatchGrid}>
          {colorSwatches.map((swatch) => (
            <div key={swatch.variable} className={sectionStyles.swatchCard}>
              <div
                className={sectionStyles.swatchColor}
                style={{ background: `var(${swatch.variable})` }}
              />
              <p className={sectionStyles.swatchName}>{swatch.name}</p>
              <p className={sectionStyles.swatchHex}>{swatch.hex}</p>
              <p className={sectionStyles.swatchUsage}>{swatch.usage}</p>
            </div>
          ))}
        </div>

        <div className={sectionStyles.typeRows}>
          {typeScale.map((row) => (
            <div key={row.label} className={sectionStyles.typeRow}>
              <div className={sectionStyles.typeMeta}>
                <strong>{row.label}</strong>
                {row.sizeLabel}
              </div>
              <div
                className={`${sectionStyles.typeSample} ${sectionStyles[row.className]}`}
              >
                {row.sample}
              </div>
            </div>
          ))}
        </div>

        <div className={sectionStyles.tileRow}>
          <div className={sectionStyles.buttonStack}>
            <button type='button' className={`${layoutStyles.btn} ${layoutStyles.btnPrimary}`}>
              Primary action
            </button>
            <button
              type='button'
              className={`${layoutStyles.btn} ${layoutStyles.btnSecondary}`}
            >
              Secondary
            </button>
            <button type='button' className={`${layoutStyles.btn} ${layoutStyles.btnGhost}`}>
              Ghost link
            </button>
            <button
              type='button'
              disabled
              className={`${layoutStyles.btn} ${layoutStyles.btnPrimary} ${layoutStyles.btnDisabled}`}
            >
              Disabled
            </button>
          </div>

          <div className={sectionStyles.demoCard}>
            <span className={sectionStyles.demoCardTag}>Farm · Broadcast</span>
            <h3 className={sectionStyles.demoCardHeading}>Elm Street Route</h3>
            <p className={sectionStyles.demoCardBody}>
              412 addresses, quarterly cadence, CASS-certified. A generic
              content-card pattern for order/campaign summaries.
            </p>
            <div className={sectionStyles.demoCardMeta}>
              <span>Next drop · Aug 14</span>
              <span>$0.61 / piece</span>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
