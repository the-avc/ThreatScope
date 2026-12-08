import { apiUrl } from '../lib/api';
import type { DateRange, Layer, LocationsResponse, PairsResponse } from '../types/api';
import { useJson } from './useJson';

export const DEFAULT_PAIR_LIMIT = 200;

export function usePairs(layer: Layer, range: DateRange) {
  return useJson<PairsResponse>(apiUrl('/api/pairs', { layer, range, limit: DEFAULT_PAIR_LIMIT }));
}

/** Origin and target rankings for a layer; only fetched while `enabled` (a country is open). */
export function useLocations(layer: Layer, range: DateRange, enabled: boolean) {
  const params = { layer, range, limit: 200 };
  const origins = useJson<LocationsResponse>(
    enabled ? apiUrl('/api/locations', { ...params, role: 'origin' }) : null,
  );
  const targets = useJson<LocationsResponse>(
    enabled ? apiUrl('/api/locations', { ...params, role: 'target' }) : null,
  );
  return { origins, targets };
}
