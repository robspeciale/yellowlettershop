import { Inter_Tight } from 'next/font/google';

/**
 * TEMPORARY — dev-only concept route (round 2, "swiss-precision").
 *
 * One family, every role — the discipline is the aesthetic. Inter Tight is
 * the narrow, display-tuned cut of Inter: at poster sizes with negative
 * tracking it reads as set grotesk type (Müller-Brockmann territory), while
 * staying crisp at 11px caps labels. Scoped to this route only; never
 * touches the shared root layout's Inter.
 */
export const interTight = Inter_Tight({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800'],
  variable: '--sp-font',
  display: 'swap',
});
