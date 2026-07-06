/**
 * Command Deck — stylized US map projection.
 *
 * This is a hand-simplified, low-vertex approximation of the continental
 * US border, traced roughly from memory for a glowing tactical-map look.
 * It is intentionally NOT survey-grade GIS data — treat it as "wireframe
 * set dressing" for the ops-console aesthetic, never as a source of truth
 * for real geography.
 */

export const US_BOUNDS = {
  lonMin: -125,
  lonMax: -66.9,
  latMin: 24.4,
  latMax: 49.4,
} as const;

/** World-space size of the map plane (three.js units). */
export const MAP_WIDTH = 16;
export const MAP_DEPTH =
  MAP_WIDTH /
  ((US_BOUNDS.lonMax - US_BOUNDS.lonMin) / (US_BOUNDS.latMax - US_BOUNDS.latMin));

/** Ground-plane size (adds margin around the outline). Kept here — not in
 * scene.tsx — so the HUD/fallback can read it without importing three/r3f. */
export const PLANE_WIDTH = MAP_WIDTH * 1.35;
export const PLANE_DEPTH = MAP_DEPTH * 1.6;

/**
 * Projects [longitude, latitude] onto the flat X/Z map plane the scene
 * renders on (Y is reserved for elevation / camera height).
 */
export function projectLonLat(lon: number, lat: number): [number, number] {
  const nx = (lon - US_BOUNDS.lonMin) / (US_BOUNDS.lonMax - US_BOUNDS.lonMin) - 0.5;
  const nz = (lat - US_BOUNDS.latMin) / (US_BOUNDS.latMax - US_BOUNDS.latMin) - 0.5;
  return [nx * MAP_WIDTH, -nz * MAP_DEPTH];
}

// Clockwise loop starting at the WA/Canada Pacific border.
export const US_OUTLINE_LONLAT: ReadonlyArray<readonly [number, number]> = [
  [-124.7, 48.4],
  [-124.1, 46.2],
  [-124.4, 43.3],
  [-124.1, 40.4],
  [-122.5, 37.8],
  [-120.6, 34.5],
  [-118.2, 33.7],
  [-117.2, 32.7],
  [-114.7, 32.5],
  [-111.0, 31.3],
  [-108.2, 31.3],
  [-106.5, 31.8],
  [-104.9, 29.5],
  [-101.4, 29.8],
  [-99.5, 27.5],
  [-97.4, 25.9],
  [-97.1, 27.8],
  [-95.3, 28.9],
  [-93.8, 29.7],
  [-91.9, 29.2],
  [-89.4, 29.2],
  [-88.0, 30.3],
  [-85.4, 29.9],
  [-83.0, 29.7],
  [-82.6, 27.8],
  [-81.8, 25.8],
  [-80.1, 26.1],
  [-80.0, 28.5],
  [-81.0, 31.0],
  [-79.9, 32.8],
  [-77.9, 34.7],
  [-75.8, 36.0],
  [-76.0, 37.3],
  [-75.2, 38.8],
  [-74.0, 40.0],
  [-71.9, 41.3],
  [-70.9, 42.3],
  [-70.2, 43.7],
  [-67.0, 44.8],
  [-69.2, 47.3],
  [-71.5, 45.0],
  [-73.3, 45.0],
  [-76.2, 43.6],
  [-79.0, 43.3],
  [-82.4, 41.7],
  [-83.1, 42.3],
  [-82.4, 45.8],
  [-84.5, 46.5],
  [-87.0, 45.8],
  [-89.6, 48.0],
  [-95.2, 49.0],
  [-104.0, 49.0],
  [-110.0, 49.0],
  [-116.0, 49.0],
  [-122.8, 49.0],
] as const;
