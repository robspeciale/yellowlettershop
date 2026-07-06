/**
 * TEMPORARY — dev-only concept route fonts (sunshine-pop).
 * Bricolage Grotesque: chunky ink-trap display with real personality.
 * Figtree: friendly, clean body sans (carried from sunshine-brutalist).
 * Spline Sans Mono: postmark / data / meta voice.
 */
import { Bricolage_Grotesque, Figtree, Spline_Sans_Mono } from 'next/font/google';

export const bricolage = Bricolage_Grotesque({
  subsets: ['latin'],
  variable: '--sp-font-display',
  display: 'swap',
});

export const figtree = Figtree({
  subsets: ['latin'],
  variable: '--sp-font-body',
  display: 'swap',
});

export const splineMono = Spline_Sans_Mono({
  subsets: ['latin'],
  variable: '--sp-font-mono',
  display: 'swap',
});
