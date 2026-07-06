// TEMPORARY — dev-only concept route (round 3, "signal-press").
// Font trio: Anton for the press-heavy display voice (from signal-yellow),
// Archivo for body, IBM Plex Mono for tracking meta. Module-scope per
// next/font requirements.

import { Anton, Archivo, IBM_Plex_Mono } from 'next/font/google';

export const pressDisplay = Anton({
  weight: '400',
  subsets: ['latin'],
  variable: '--font-press-display',
  display: 'swap',
});

export const pressBody = Archivo({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--font-press-body',
  display: 'swap',
});

export const pressMono = IBM_Plex_Mono({
  weight: ['400', '500', '600'],
  subsets: ['latin'],
  variable: '--font-press-mono',
  display: 'swap',
});
