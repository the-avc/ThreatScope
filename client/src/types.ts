// API response types, copied by hand from server/src/types.ts (keep the two in step).

export type Layer = 'L3' | 'L7';
export type DateRange = '1d' | '7d' | '14d' | '30d' | '60d' | '90d';

export interface PairObservation {
  layer: Layer;
  originCode: string; // alpha-2, or Cloudflare special codes such as "T1" (Tor)
  originName: string;
  targetCode: string;
  targetName: string;
  value: number;
  rank: number;
}

export interface LocationObservation {
  layer: Layer;
  role: 'origin' | 'target';
  code: string;
  name: string;
  value: number;
  rank: number;
}

export interface SourceMeta {
  dateStart: string;
  dateEnd: string;
  lastUpdated: string;
  normalization: string;
  units: { name: string; value: string }[];
  confidenceInfo: { level?: number; annotations?: unknown[] } | null;
  fetchedAt: string;
}

export interface PairsResponse {
  meta: SourceMeta;
  data: PairObservation[];
}

export interface LocationsResponse {
  meta: SourceMeta;
  data: LocationObservation[];
}

// What the detail panel is showing
export type Selection =
  { kind: 'pair'; pair: PairObservation } | { kind: 'country'; code: string; name: string };

// Map files in /public (made by scripts/build-geo.mjs from Natural Earth)
export type Centroids = Record<string, { lat: number; lng: number; name: string }>;

export interface CountryFeature {
  type: 'Feature';
  properties: { code: string; name: string };
  geometry: { type: 'Polygon' | 'MultiPolygon'; coordinates: unknown };
}

export interface CountryCollection {
  type: 'FeatureCollection';
  features: CountryFeature[];
}
