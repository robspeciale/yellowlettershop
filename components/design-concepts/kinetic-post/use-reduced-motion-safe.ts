'use client';

import * as React from 'react';
import { useReducedMotion } from 'motion/react';

/**
 * TEMPORARY — dev-only concept route (round 3, "kinetic-post").
 *
 * SSR-safe prefers-reduced-motion. The server always renders the
 * non-reduced markup; branching on useReducedMotion() directly during
 * hydration mismatches the server HTML when the user has reduced motion
 * enabled (structural branches, differing hint copy). This hook returns
 * false for the hydration render and flips to the real preference in a
 * layout effect — before first paint — so reduced-motion users never see
 * (or run) the animated variant and hydration always matches.
 */

const useIsoLayoutEffect =
  typeof window !== 'undefined' ? React.useLayoutEffect : React.useEffect;

export function useReducedMotionSafe(): boolean {
  const pref = useReducedMotion() ?? false;
  const [mounted, setMounted] = React.useState(false);

  useIsoLayoutEffect(() => {
    setMounted(true);
  }, []);

  return mounted && pref;
}
