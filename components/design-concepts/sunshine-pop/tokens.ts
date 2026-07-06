/**
 * TEMPORARY — dev-only concept route tokens (sunshine-pop).
 * TS-side constants for values motion needs as animatable strings.
 * CSS-side twins live in pop.module.css `.root`.
 */
export const INK = '#221d11';

export const YELLOW = {
  logo: '#fbd364', // sampled from public/yls-logo.png (dominant fill)
  hover: '#f6cf62',
  cta: '#e0b431',
  y400: '#facc15',
  y500: '#eab308',
} as const;

/** The single non-yellow accent allowed in this direction. */
export const CORAL = '#ff6b4a';

export const SHADOW = {
  cardRest: `7px 7px 0 0 ${INK}`,
  cardPop: `12px 12px 0 0 ${INK}`,
  btnRest: `5px 5px 0 0 ${INK}`,
  btnHover: `8px 8px 0 0 ${INK}`,
  btnPressed: `0px 0px 0 0 ${INK}`,
  heroRest: `8px 8px 0 0 ${INK}`,
  heroHover: `12px 12px 0 0 ${INK}`,
  none: `0px 0px 0 0 ${INK}`,
} as const;

/** Default physical spring — snappy, minimal overshoot. */
export const SPRING = { type: 'spring', stiffness: 520, damping: 26, mass: 0.7 } as const;

/** Loose spring with a visible overshoot — the "pop". */
export const SPRING_POP = { type: 'spring', stiffness: 640, damping: 17, mass: 0.62 } as const;

/** Very stiff, heavy spring — the stamp THUNK. */
export const SPRING_THUNK = { type: 'spring', stiffness: 950, damping: 32, mass: 1 } as const;

/** Knob/checkbox overshoot spring. */
export const SPRING_KNOB = { type: 'spring', stiffness: 760, damping: 16, mass: 0.7 } as const;

/** Instant swap used when prefers-reduced-motion is set. */
export const INSTANT = { duration: 0 } as const;
