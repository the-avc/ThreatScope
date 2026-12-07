/** Internal data model, independent of Cloudflare's response format. */

export type Layer = 'L3' | 'L7';
export type LocationRole = 'origin' | 'target';

export interface PairObservation {
  layer: Layer;
  originCode: string; // ISO 3166-1 alpha-2
  originName: string;
  targetCode: string;
  targetName: string;
  value: number; // share of the layer's total, see SourceMeta.normalization / units
  rank: number; // 1-based position in Radar's top_0 list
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
  dateStart: string; // start of the data window (from Radar)
  dateEnd: string; // end of the data window (from Radar)
  lastUpdated: string; // when Radar last updated this dataset
  normalization: string; // e.g. "PERCENTAGE"
  units: { name: string; value: string }[]; // e.g. [{ name: "*", value: "bytes" }]
  confidenceInfo: { level?: number; annotations?: unknown[] } | null;
  fetchedAt: string; // when OUR server fetched it
}

export interface Dataset<T> {
  meta: SourceMeta;
  data: T[];
}
