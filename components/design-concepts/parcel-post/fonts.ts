import { Oswald, Barlow, Share_Tech_Mono } from 'next/font/google';

/**
 * TEMPORARY — dev-only concept route (round 4, "parcel-post").
 *
 * Three voices from the loading dock. Oswald is the condensed label sans —
 * stencilled dock signage, carton headlines, handling marks. Barlow is the
 * clean workhorse body (born from California signage lettering — it reads
 * like fleet livery). Share Tech Mono is the label printer: OCR-flavored
 * tracking codes, weights, dims, and manifest figures. Scoped to this route only.
 */

export const ppDisplay = Oswald({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--pp-display',
  display: 'swap',
});

export const ppBody = Barlow({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--pp-body',
  display: 'swap',
});

export const ppMono = Share_Tech_Mono({
  subsets: ['latin'],
  weight: ['400'],
  variable: '--pp-mono',
  display: 'swap',
});
