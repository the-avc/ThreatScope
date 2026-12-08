export interface Centroid {
  lat: number;
  lng: number;
  name: string;
}
export type Centroids = Record<string, Centroid>;

export interface CountryFeature {
  type: 'Feature';
  properties: { code: string; name: string };
  geometry: { type: 'Polygon' | 'MultiPolygon'; coordinates: unknown };
}
export interface CountryCollection {
  type: 'FeatureCollection';
  features: CountryFeature[];
}

/**
 * Non-country codes (T1 = Tor network, XX = unknown) have no geography.
 * They are drawn from one clearly labelled placeholder point in Antarctica,
 * which never appears in the attack data itself.
 */
export const PLACEHOLDER_POINT = { lat: -78, lng: 0 };
const PLACEHOLDER_CODES = new Set(['T1', 'XX']);

export interface ResolvedPoint {
  lat: number;
  lng: number;
  placeholder: boolean;
}

const warned = new Set<string>();

/** Where to draw a location, or null if we have no coordinates (shown in the table only). */
export function resolvePoint(code: string, centroids: Centroids): ResolvedPoint | null {
  if (PLACEHOLDER_CODES.has(code)) return { ...PLACEHOLDER_POINT, placeholder: true };
  const c = centroids[code];
  if (c) return { lat: c.lat, lng: c.lng, placeholder: false };
  if (!warned.has(code)) {
    warned.add(code);
    console.warn(`[globe] no centroid for location code "${code}"; shown in the table only`);
  }
  return null;
}
