/**
 * TEMPORARY — dev-only concept route, not part of the shipping app.
 * Round-2 concept direction "golden-hour": premium daylight SaaS —
 * warm-white ground, glass cards, gold-as-light. See
 * components/design-concepts/golden-hour/ for the implementation.
 * Delete this tree once a direction is chosen.
 */

import type { Metadata } from 'next';

import { GoldenHourConcept } from '@/components/design-concepts/golden-hour/golden-hour-page';

export const metadata: Metadata = {
  title: 'Golden Hour — YLS Concept',
  robots: { index: false, follow: false },
};

export default function GoldenHourConceptPage() {
  return <GoldenHourConcept />;
}
