/**
 * TEMPORARY — dev-only concept route ("golden-standard"), not shipping UI.
 * Fonts loaded at module scope (own file, per concept-isolation rules),
 * exposed as CSS variables consumed only by golden-standard CSS modules.
 */
import { Albert_Sans, Onest } from 'next/font/google';

/** Display face — geometric-humanist, quietly characterful. */
export const gsDisplay = Onest({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--gs-font-display',
  display: 'swap',
});

/** Body face — warm, open sans for running text and UI chrome. */
export const gsBody = Albert_Sans({
  subsets: ['latin'],
  weight: ['400', '500', '600', '700'],
  variable: '--gs-font-body',
  display: 'swap',
});
