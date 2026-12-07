import type { RadarGet } from '../cloudflare/client.js';
import {
  ENDPOINTS,
  datasetParams,
  locationsKey,
  pairsKey,
  type DateRange,
} from '../cloudflare/endpoints.js';
import { parseLocations, parsePairs } from '../cloudflare/parsers.js';
import type {
  Dataset,
  Layer,
  LocationObservation,
  LocationRole,
  PairObservation,
} from '../types/models.js';
import { DatasetCache } from './cache.js';

const MINUTE = 60_000;

/** Radar refreshes roughly every 15 minutes; long windows barely move, so refresh them less. */
export function ttlFor(range: DateRange): number {
  return ['1d', '7d', '14d'].includes(range) ? 15 * MINUTE : 60 * MINUTE;
}

export interface RadarService {
  getPairs(layer: Layer, range: DateRange, limit: number): Promise<Dataset<PairObservation>>;
  getLocations(
    layer: Layer,
    role: LocationRole,
    range: DateRange,
    limit: number,
  ): Promise<Dataset<LocationObservation>>;
}

/**
 * Business logic behind the routes. Each (dataset, range) is fetched from Cloudflare at most
 * once per TTL, always at Radar's maximum limit, then sliced to the requested `limit`.
 * So the number of upstream calls doesn't depend on how many users or limits there are.
 */
export function createRadarService(
  radarGet: RadarGet,
  cache = new DatasetCache(),
  now: () => Date = () => new Date(),
): RadarService {
  return {
    async getPairs(layer, range, limit) {
      const key = pairsKey(layer);
      const dataset = await cache.get(`${key}:${range}`, ttlFor(range), async () =>
        parsePairs(
          await radarGet(ENDPOINTS[key].path, datasetParams(range)),
          layer,
          now().toISOString(),
        ),
      );
      return { meta: dataset.meta, data: dataset.data.slice(0, limit) };
    },

    async getLocations(layer, role, range, limit) {
      const key = locationsKey(layer, role);
      const dataset = await cache.get(`${key}:${range}`, ttlFor(range), async () =>
        parseLocations(
          await radarGet(ENDPOINTS[key].path, datasetParams(range)),
          layer,
          role,
          now().toISOString(),
        ),
      );
      return { meta: dataset.meta, data: dataset.data.slice(0, limit) };
    },
  };
}
