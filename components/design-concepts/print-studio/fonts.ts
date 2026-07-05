import { Fraunces, Work_Sans, IBM_Plex_Mono } from 'next/font/google';

/**
 * Font pairing for the print-studio concept, scoped to this route only
 * (never touches the shared root layout's Inter). Each loader defines a
 * CSS variable consumed by print-studio-tokens.module.css's font stack —
 * apply all three `.variable` classNames on the page's outer wrapper.
 *
 * - Fraunces: display serif with pronounced ink-trap/soft-serif detailing —
 *   reads as set type on a press, not a generic web serif.
 * - Work Sans: humanist grotesk body/UI face — distinct from the old
 *   baseline's Inter, warmer x-height, still highly legible at small sizes.
 * - IBM Plex Mono: small-caps labels, plate numbers, print specs — the
 *   "printed on the back of the job ticket" detail.
 */

export const fraunces = Fraunces({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  style: ['normal', 'italic'],
  variable: '--ps-font-display-family',
  display: 'swap',
});

export const workSans = Work_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600'],
  variable: '--ps-font-body-family',
  display: 'swap',
});

export const plexMono = IBM_Plex_Mono({
  subsets: ['latin'],
  weight: ['500', '600'],
  variable: '--ps-font-mono-family',
  display: 'swap',
});

export const printStudioFontVariables = `${fraunces.variable} ${workSans.variable} ${plexMono.variable}`;
