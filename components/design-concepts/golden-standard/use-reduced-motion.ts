'use client';

import * as React from 'react';

/**
 * TEMPORARY — dev-only concept route ("golden-standard").
 * Defaults to `true` before hydration so the server render and the very
 * first client render are both the static (no-motion) variant — no
 * hydration mismatch, and reduced-motion visitors never see movement.
 */
export function useGsReducedMotion(): boolean {
  const [reduced, setReduced] = React.useState(true);

  React.useEffect(() => {
    const query = window.matchMedia('(prefers-reduced-motion: reduce)');
    setReduced(query.matches);

    const onChange = (event: MediaQueryListEvent) => setReduced(event.matches);
    query.addEventListener('change', onChange);
    return () => query.removeEventListener('change', onChange);
  }, []);

  return reduced;
}
