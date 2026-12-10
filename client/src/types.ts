// The shapes of the data the app works with.
// The API types are copied by hand from server/src/types.ts: keep the two in step.
//
// Quick TypeScript guide:
//   type Layer = 'L3' | 'L7'   a string that can only be 'L3' or 'L7'
//   interface X { a: string }  an object that has a field `a` holding text
//   field?: ...                the field may be missing
//   string[]                   a list (array) of strings

export type Layer = "L3" | "L7";
export type DateRange = "1d" | "7d" | "14d" | "30d" | "60d" | "90d";

// One origin → target pair (one arc on the globe, one row in the table)
export interface PairObservation {
  layer: Layer;
  originCode: string; // 2-letter country code, or Cloudflare's "T1" (Tor) / "XX" (unknown)
  originName: string;
  targetCode: string;
  targetName: string;
  value: number; // share of all attack traffic in this layer and period, e.g. 6.89 (%)
  rank: number; // 1 = biggest
}

// One country in the top origins or top targets list
export interface LocationObservation {
  layer: Layer;
  role: "origin" | "target";
  code: string;
  name: string;
  value: number;
  rank: number;
}

// Where the data came from (sent as `meta` next to the rows)
export interface SourceMeta {
  dateStart: string; // start of the data window (ISO date text)
  dateEnd: string; // end of the data window
  lastUpdated: string; // when Cloudflare last updated the data
  normalization: string; // "PERCENTAGE": values are shares, not counts
  units: { name: string; value: string }[]; // e.g. [{ name: "*", value: "requests" }]
  confidenceInfo: { level?: number; annotations?: unknown[] } | null;
  fetchedAt: string; // when our server last got this data from Cloudflare
}

// What GET /api/pairs answers with
export interface PairsResponse {
  meta: SourceMeta;
  data: PairObservation[];
}

// What GET /api/locations answers with
export interface LocationsResponse {
  meta: SourceMeta;
  data: LocationObservation[];
}

// What the detail panel is showing: EITHER a pair OR a country.
// Check `kind` first: if (selection.kind === 'pair') { selection.pair ... } else { selection.code ... }
export type Selection =
  | { kind: "pair"; pair: PairObservation }
  | { kind: "country"; code: string; name: string };

// ---------- Map files in /public (made by scripts/build-geo.mjs from Natural Earth) ----------

// country-centroids.json: the point where each country's label/dot goes, by country code.
// { "US": { lat: 39.8, lng: -98.6, name: "United States" }, "IN": {...}, ... }
export interface Centroids {
  [code: string]: { lat: number; lng: number; name: string };
}

// One country shape in countries-110m.geojson (GeoJSON format)
export interface CountryFeature {
  type: "Feature";
  properties: { code: string; name: string };
  geometry: { type: "Polygon" | "MultiPolygon"; coordinates: unknown };
}

// The whole countries-110m.geojson file
export interface CountryCollection {
  type: "FeatureCollection";
  features: CountryFeature[];
}
