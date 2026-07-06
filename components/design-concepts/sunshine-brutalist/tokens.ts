/**
 * TEMPORARY — dev-only concept route tokens (sunshine-brutalist).
 * TS-side constants for values motion needs as animatable strings.
 * The CSS-side twins live in sunshine.module.css `.root`.
 */
export const INK = '#221d11';

export const YELLOW = {
  logo: '#fbd364', // sampled from public/yls-logo.png (dominant fill)
  hover: '#f6cf62', // current code-side hover
  cta: '#e0b431', // current code-side CTA
  y400: '#facc15', // tailwind yellow-400
  y500: '#eab308', // tailwind yellow-500
} as const;

export const SHADOW = {
  cardRest: `6px 6px 0 0 ${INK}`,
  cardPop: `10px 10px 0 0 ${INK}`,
  btnRest: `4px 4px 0 0 ${INK}`,
  btnHover: `6px 6px 0 0 ${INK}`,
  btnPressed: `1px 1px 0 0 ${INK}`,
  none: `0px 0px 0 0 ${INK}`,
} as const;

/** Snappy physical spring for press/tilt micro-interactions. */
export const SPRING = { type: 'spring', stiffness: 520, damping: 26, mass: 0.7 } as const;

/** Instant swap used when prefers-reduced-motion is set. */
export const INSTANT = { duration: 0 } as const;
