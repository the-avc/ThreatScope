import { useCallback, useEffect, useState } from 'react';
import { apiUrl } from '../lib/api';
import { isStale } from '../lib/freshness';
import type { DateRange, Layer, LocationsResponse, PairsResponse, SourceMeta } from '../types/api';
import { useJson } from './useJson';

export const DEFAULT_PAIR_LIMIT = 200;

/** How often an open page asks the API for newer data. */
const REFRESH_EVERY_MS = 2 * 60_000;
/**
 * When the server answers with old data, it is fetching newer data from Cloudflare right now
 * (that can take up to a minute for heavy queries). Ask again after these delays.
 */
const STALE_RETRY_DELAYS_MS = [5_000, 10_000, 20_000, 40_000];

export function usePairs(layer: Layer, range: DateRange) {
  const state = useJson<PairsResponse>(
    apiUrl('/api/pairs', { layer, range, limit: DEFAULT_PAIR_LIMIT }),
    REFRESH_EVERY_MS,
  );
  const meta = state.status === 'success' ? state.data.meta : null;
  const { refreshNow } = state;

  // `round` restarts the re-asking (the Refresh button); `gaveUp` marks the data we stopped on.
  const [round, setRound] = useState(0);
  const [gaveUp, setGaveUp] = useState<{ meta: SourceMeta; round: number } | null>(null);

  useEffect(() => {
    if (!meta || !isStale(meta)) return;
    let step = 0;
    let timer: ReturnType<typeof setTimeout>;
    const next = () => {
      const delay = STALE_RETRY_DELAYS_MS[step++];
      if (delay === undefined) {
        setGaveUp({ meta, round });
        return;
      }
      timer = setTimeout(() => {
        refreshNow();
        next();
      }, delay);
    };
    next();
    return () => clearTimeout(timer); // newer data arrived, or the layer/range changed
  }, [meta, round, refreshNow]);

  /** Still waiting for newer data (only meaningful when the data is old). */
  const checking = meta !== null && !(gaveUp?.meta === meta && gaveUp.round === round);

  const retry = useCallback(() => {
    refreshNow();
    setRound((r) => r + 1);
  }, [refreshNow]);

  return { ...state, checking, retry };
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
