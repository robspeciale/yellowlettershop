/**
 * TEMPORARY — dev-only concept route, not part of the shipping app.
 * Round-3 concept direction "golden-standard": golden-hour evolved —
 * warm-white premium ground where gold is STRUCTURAL (gilded rules,
 * gold numerals, a standing sun panel) and every element answers the
 * cursor. See components/design-concepts/golden-standard/.
 * Delete this tree once a direction is chosen.
 */

import type { Metadata } from 'next';

import { GoldenStandardConcept } from '@/components/design-concepts/golden-standard/golden-standard-page';

export const metadata: Metadata = {
  title: 'Golden Standard — YLS Concept',
  robots: { index: false, follow: false },
};

export default function GoldenStandardConceptPage() {
  return <GoldenStandardConcept />;
}
