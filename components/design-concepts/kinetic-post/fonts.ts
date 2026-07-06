import { Archivo, IBM_Plex_Mono } from 'next/font/google';

/**
 * TEMPORARY — dev-only concept route (round 3, "kinetic-post").
 *
 * Two voices, one machine. Archivo is the grotesk chassis — at 800/900 with
 * negative tracking it sets like poster signage; at 400 it is a quiet UI
 * body. IBM Plex Mono is every moving part: split-flap tiles, odometer
 * numerals, tracking codes, table data. Scoped to this route only.
 */

export const kpSans = Archivo({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700', '800', '900'],
  variable: '--kp-sans',
  display: 'swap',
});

export const kpMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--kp-mono',
  display: 'swap',
});
