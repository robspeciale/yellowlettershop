/**
 * TEMPORARY — dev-only index of the design-concept routes.
 * Plain styling on purpose; delete alongside the concept trees once a
 * direction is chosen.
 */

import type { Metadata } from 'next';
import Link from 'next/link';

export const metadata: Metadata = {
  title: 'YLS Design Concepts',
  robots: { index: false, follow: false },
};

type Concept = { slug: string; name: string; description: string };

const round3: Concept[] = [
  {
    slug: 'signal-press',
    name: 'Signal Press',
    description:
      'Signal Yellow x Swiss Precision: print-press masthead, odometer counters, magnetic hover on ops tables.',
  },
  {
    slug: 'sunshine-pop',
    name: 'Sunshine Pop',
    description:
      'Sunshine Brutalist evolved: sticker sheet energy, tilt cards, and a stamped MAIL IT button with confetti.',
  },
  {
    slug: 'golden-standard',
    name: 'Golden Standard',
    description:
      'Golden Hour refined: warm premium SaaS with glass panels, spark accents, and magnetic tilt product cards.',
  },
  {
    slug: 'kinetic-post',
    name: 'Kinetic Post',
    description:
      'Signal Yellow in motion: split-flap dispatch board, kinetic kicker type, live-updating postal tables.',
  },
];

const round2: Concept[] = [
  {
    slug: 'signal-yellow',
    name: 'Signal Yellow',
    description:
      'Industrial print-floor energy: conveyor hero, ops strip, yellow as a safety-signal accent on near-black.',
  },
  {
    slug: 'swiss-precision',
    name: 'Swiss Precision',
    description:
      'Typographic poster on pure white: visible hairline grid, huge grotesk type, surgical yellow highlights.',
  },
  {
    slug: 'sunshine-brutalist',
    name: 'Sunshine Brutalist',
    description:
      'Neo-brutalist warmth: chunky borders, hard shadows, saturated yellow blocks and stamped UI kit.',
  },
  {
    slug: 'golden-hour',
    name: 'Golden Hour',
    description:
      'Premium daylight SaaS: warm-white ground, glass cards, gold treated as light rather than paint.',
  },
];

function ConceptSection({ title, concepts }: { title: string; concepts: Concept[] }) {
  return (
    <section style={{ marginBottom: 40 }}>
      <h2 style={{ fontSize: 20, marginBottom: 16 }}>{title}</h2>
      <ul style={{ listStyle: 'none', padding: 0, display: 'grid', gap: 20 }}>
        {concepts.map((c) => (
          <li key={c.slug} style={{ border: '1px solid #ddd', borderRadius: 8, padding: 20 }}>
            <Link href={`/design-concepts/${c.slug}`} style={{ fontSize: 18, fontWeight: 600 }}>
              {c.name}
            </Link>
            <p style={{ margin: '8px 0 0', color: '#555' }}>{c.description}</p>
          </li>
        ))}
      </ul>
    </section>
  );
}

export default function DesignConceptsIndexPage() {
  return (
    <main style={{ maxWidth: 720, margin: '0 auto', padding: '48px 24px', fontFamily: 'system-ui, sans-serif' }}>
      <h1 style={{ fontSize: 28, marginBottom: 8 }}>Design Concepts</h1>
      <p style={{ color: '#555', marginBottom: 32 }}>
        Dev-only concept directions. Not part of the shipping app.
      </p>
      <ConceptSection title="Round 3 — evolved (newest)" concepts={round3} />
      <ConceptSection title="Round 2" concepts={round2} />
    </main>
  );
}
