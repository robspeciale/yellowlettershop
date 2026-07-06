/**
 * TEMPORARY — dev-only concept route fonts (sunshine-brutalist).
 * Gabarito: chunky, characterful display sans (700–900 in use).
 * Figtree: clean, friendly body sans.
 */
import { Gabarito, Figtree } from 'next/font/google';

export const gabarito = Gabarito({
  subsets: ['latin'],
  variable: '--sb-font-display',
  display: 'swap',
});

export const figtree = Figtree({
  subsets: ['latin'],
  variable: '--sb-font-body',
  display: 'swap',
});
