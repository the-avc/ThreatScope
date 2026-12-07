import type { Layer, LocationRole } from '../types/models.js';

/** Every Cloudflare Radar endpoint and query parameter the app uses lives in this file. */

export const RADAR_BASE_URL = 'https://api.cloudflare.com/client/v4';

/** Date windows users can pick. A fixed list keeps the number of upstream datasets bounded. */
export const DATE_RANGES = ['1d', '7d', '14d', '30d', '60d', '90d'] as const;
export type DateRange = (typeof DATE_RANGES)[number];
export const DEFAULT_DATE_RANGE: DateRange = '7d';

/** Radar rejects `limit` above 200, so we always fetch the maximum once and slice locally. */
export const RADAR_MAX_LIMIT = 200;

export const ENDPOINTS = {
  l3Pairs: { path: '/radar/attacks/layer3/top/attacks', layer: 'L3' },
  l3Origins: { path: '/radar/attacks/layer3/top/locations/origin', layer: 'L3', role: 'origin' },
  l3Targets: { path: '/radar/attacks/layer3/top/locations/target', layer: 'L3', role: 'target' },
  l7Pairs: { path: '/radar/attacks/layer7/top/attacks', layer: 'L7' },
  l7Origins: { path: '/radar/attacks/layer7/top/locations/origin', layer: 'L7', role: 'origin' },
  l7Targets: { path: '/radar/attacks/layer7/top/locations/target', layer: 'L7', role: 'target' },
} as const satisfies Record<string, { path: string; layer: Layer; role?: LocationRole }>;

export type DatasetKey = keyof typeof ENDPOINTS;

export function pairsKey(layer: Layer): DatasetKey {
  return layer === 'L3' ? 'l3Pairs' : 'l7Pairs';
}

export function locationsKey(layer: Layer, role: LocationRole): DatasetKey {
  if (layer === 'L3') return role === 'origin' ? 'l3Origins' : 'l3Targets';
  return role === 'origin' ? 'l7Origins' : 'l7Targets';
}

/**
 * Query params sent for every dataset.
 * - A date window is required by Radar (HTTP 400 without one).
 * - No `limitPerLocation`: we show the real top pairs as Radar ranks them.
 */
export function datasetParams(range: DateRange, limit: number = RADAR_MAX_LIMIT) {
  return { format: 'json', dateRange: range, limit: String(limit) };
}
