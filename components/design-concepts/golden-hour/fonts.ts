/**
 * TEMPORARY — dev-only concept route ("golden-hour"), not shipping UI.
 * Fonts are loaded at module scope here (own file, per concept-isolation
 * rules) and exposed as CSS variables consumed by the golden-hour CSS
 * modules only. Delete alongside the concept tree once a direction wins.
 */
import { Albert_Sans, Onest } from 'next/font/google';

/** Display face — geometric-humanist, low-contrast, quietly characterful. */
export const ghDisplay = Onest({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--gh-font-display',
  display: 'swap',
});

/** Body face — warm, open sans for running text and UI chrome. */
export const ghBody = Albert_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--gh-font-body',
  display: 'swap',
});
