// Our own data shapes (the client has a copy in client/src/types.ts: keep the two in step)

export type Layer = 'L3' | 'L7';
export type Role = 'origin' | 'target';
export type DateRange = '1d' | '7d' | '14d' | '30d' | '60d' | '90d';

export interface PairObservation {
  layer: Layer;
  originCode: string; // 2-letter country code, or Cloudflare's "T1" (Tor) / "XX" (unknown)
  originName: string;
  targetCode: string;
  targetName: string;
  value: number; // share of the layer's total (see meta.normalization and meta.units)
  rank: number; // 1 = biggest
}

export interface LocationObservation {
  layer: Layer;
  role: Role;
  code: string;
  name: string;
  value: number;
  rank: number;
}

export interface SourceMeta {
  dateStart: string; // start of Cloudflare's data window
  dateEnd: string; // end of Cloudflare's data window
  lastUpdated: string; // when Cloudflare last updated the data
  normalization: string; // e.g. "PERCENTAGE"
  units: { name: string; value: string }[]; // e.g. [{ name: "*", value: "bytes" }]
  confidenceInfo: { level?: number; annotations?: unknown[] } | null;
  fetchedAt: string; // when WE got it from Cloudflare
}

export interface PairsData {
  meta: SourceMeta;
  data: PairObservation[];
}

export interface LocationsData {
  meta: SourceMeta;
  data: LocationObservation[];
}
