/**
 * Builds the globe's geographic data from Natural Earth (public domain, naturalearthdata.com).
 *
 *   public/countries-110m.geojson   country outlines (1:110m), trimmed to { code, name }
 *   public/country-centroids.json   alpha-2 code → { lat, lng, name }
 *
 * Centroids are Natural Earth's LABEL_Y / LABEL_X "label points": a well-known point that always
 * lies inside the country, unlike a geometric centroid which can fall in the sea.
 * They come from the 1:50m set, because 1:110m omits small places such as Hong Kong and Singapore.
 * Gaps (French overseas regions, Gibraltar, Caribbean Netherlands, US Minor Outlying Islands) are
 * filled from the 1:10m map-units and countries layers, which list them separately.
 *
 * Run once (output is committed): node scripts/build-geo.mjs
 */
import { writeFile } from 'node:fs/promises';

const SOURCE = 'https://raw.githubusercontent.com/nvkelso/natural-earth-vector/v5.1.2/geojson';
const OUTLINES_URL = `${SOURCE}/ne_110m_admin_0_countries.geojson`;
// Label-point sources in priority order; later ones only fill codes still missing.
const POINT_URLS = [
  `${SOURCE}/ne_50m_admin_0_countries.geojson`,
  `${SOURCE}/ne_10m_admin_0_map_units.geojson`,
  `${SOURCE}/ne_10m_admin_0_countries.geojson`,
];

async function download(url) {
  const res = await fetch(url, { signal: AbortSignal.timeout(60_000) });
  if (!res.ok) throw new Error(`HTTP ${res.status} for ${url}`);
  return res.json();
}

/** Natural Earth puts "-99" in ISO_A2 for a few countries (e.g. France); ISO_A2_EH fixes those. */
function alpha2(props) {
  const code = [props.ISO_A2_EH, props.ISO_A2].find((c) => /^[A-Z]{2}$/.test(c ?? ''));
  return code ?? null;
}

const round = (n) => Math.round(n * 100) / 100;
const roundCoords = (c) => (typeof c[0] === 'number' ? c.map(round) : c.map(roundCoords));

const [outlines, ...pointSets] = await Promise.all([OUTLINES_URL, ...POINT_URLS].map(download));

const features = outlines.features
  .map((f) => ({
    type: 'Feature',
    properties: { code: alpha2(f.properties), name: f.properties.NAME },
    geometry: { type: f.geometry.type, coordinates: roundCoords(f.geometry.coordinates) },
  }))
  .filter((f) => f.properties.code);

const centroids = {};
for (const f of pointSets.flatMap((set) => set.features)) {
  const code = alpha2(f.properties);
  const { LABEL_Y: lat, LABEL_X: lng, NAME: name } = f.properties;
  if (!code || !Number.isFinite(lat) || !Number.isFinite(lng) || centroids[code]) continue;
  centroids[code] = { lat: round(lat), lng: round(lng), name };
}
const sorted = Object.fromEntries(Object.entries(centroids).sort(([a], [b]) => a.localeCompare(b)));

await writeFile(
  'public/countries-110m.geojson',
  JSON.stringify({ type: 'FeatureCollection', features }),
);
await writeFile('public/country-centroids.json', JSON.stringify(sorted, null, 2) + '\n');

console.log(`outlines: ${features.length} countries, centroids: ${Object.keys(sorted).length}`);
