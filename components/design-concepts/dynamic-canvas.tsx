'use client';

import * as React from 'react';

// Loaded client-only: three/@react-three/fiber must never touch the server
// render or the SSR bundle. This is the ONLY file every concept worktree
// shares — keep the prop signature (children / fallback / className) stable.
//
// generative-signal worktree note: this copy of the helper no longer routes
// `children` through @react-three/fiber's <Canvas>. r3f@8 (the React-18
// line, required since this repo pins react@^18.3.1) is incompatible with
// Next.js 15's App Router client runtime — Next vendors its own React
// internals for "app-pages-browser" regardless of the project's installed
// React version, and r3f@8's reconciler crashes reading them
// ("Cannot read properties of undefined (reading 'ReactCurrentOwner')"),
// reproducibly, in both dev and production builds. r3f@9 fixes this but
// requires react@^19, a repo-wide upgrade out of scope here. See
// docs/temp/NEW_UI_RESEARCH_generative-signal.md for the full writeup.
// `children` is now expected to be a plain React component that manages its
// own imperative three.js WebGLRenderer (see signal-scene.tsx) — the
// children/fallback/className contract other concept worktrees rely on is
// unchanged.

export interface DynamicCanvasProps {
  /** The r3f scene graph rendered inside <Canvas> — meshes, lights, etc. */
  children: React.ReactNode;
  /** Static replacement shown during SSR, before hydration, and whenever
   *  the visitor has requested reduced motion. Should be visually close
   *  to the WebGL scene (e.g. a poster image or a plain CSS gradient). */
  fallback: React.ReactNode;
  /** Applied to the outer wrapper div; use it for sizing/positioning. */
  className?: string;
}

function usePrefersReducedMotion(): boolean {
  // Default true so the very first client render (pre-effect) still matches
  // the server-rendered fallback and avoids a hydration mismatch.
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

/**
 * Shared helper for the new-UI concept explorations.
 *
 * Only mounts `children` once the component is hydrated on the client AND
 * the visitor has not requested reduced motion — otherwise it renders
 * `fallback`. This is the single point every concept worktree should route
 * 3D/canvas scenes through, so keep the props (children, fallback,
 * className) exactly as they are.
 */
export function DynamicCanvas({
  children,
  fallback,
  className,
}: DynamicCanvasProps) {
  const [mounted, setMounted] = React.useState(false);
  const reducedMotion = usePrefersReducedMotion();

  React.useEffect(() => {
    setMounted(true);
  }, []);

  const showCanvas = mounted && !reducedMotion;

  return <div className={className}>{showCanvas ? children : fallback}</div>;
}
