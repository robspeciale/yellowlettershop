// TEMPORARY — new-ui-001 concept exploration ("generative-signal").
// The "get some inspiration" moment: a template gallery grid where each
// card tilts toward the cursor. No client-only state lives at this level,
// so it stays a server component; interactivity is isolated to TemplateCard.

import { templateItems } from './tokens';
import { TemplateCard } from './template-card';
import layoutStyles from '@/app/design-concepts/generative-signal/generative-signal.module.css';
import sectionStyles from '@/app/design-concepts/generative-signal/generative-signal-sections.module.css';

export function TemplateGallerySection() {
  return (
    <section className={layoutStyles.section}>
      <div className={layoutStyles.sectionInner}>
        <div className={layoutStyles.sectionHead}>
          <div>
            <span className={layoutStyles.sectionEyebrow}>Get some inspiration</span>
            <h2 className={layoutStyles.sectionHeading}>Templates, tuned to your farm</h2>
          </div>
          <p className={layoutStyles.sectionNote}>
            Hover a card — each one tilts toward your cursor and catches a
            light, the same parallax language as the hero field above.
          </p>
        </div>
        <div className={sectionStyles.galleryGrid}>
          {templateItems.map((item) => (
            <TemplateCard key={item.id} item={item} />
          ))}
        </div>
      </div>
    </section>
  );
}
