// Response types of the ThreatScope API.
// Copied by hand from server/src/types/models.ts: keep the two files in step.

export interface HealthResponse {
  status: 'ok';
}

export type Layer = 'L3' | 'L7';
export type LocationRole = 'origin' | 'target';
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
  role: LocationRole;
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

export interface Dataset<T> {
  meta: SourceMeta;
  data: T[];
}

export type PairsResponse = Dataset<PairObservation>;
export type LocationsResponse = Dataset<LocationObservation>;

export interface ApiError {
  error: string;
  details?: { field: string; message: string }[];
}
