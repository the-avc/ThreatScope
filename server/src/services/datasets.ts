import {
  locationsKey,
  pairsKey,
  type DatasetKey,
  type DateRange,
} from '../cloudflare/endpoints.js';
import { getLatestLocations, getLatestPairs } from '../db/queries.js';
import { runIngestion } from '../ingestion/ingest.js';
import type { Dataset, Layer, LocationRole } from '../types/models.js';

// On-demand refresh ("stale-while-revalidate"):
// 1. Requests are answered from memory, so they are fast (no database trip).
// 2. If the data is older than its freshness limit, that one dataset is refreshed from
//    Cloudflare. We wait up to 3 seconds for it; if Cloudflare is slower, the visitor gets
//    the stored data now and the new data on their next request.
// 3. Nobody visiting means nothing is refreshed (the daily run still keeps things current).

const MINUTE = 60_000;

/** How long data counts as fresh. Short windows change faster than long ones. */
export function freshForMs(range: DateRange): number {
  return ['1d', '7d', '14d'].includes(range) ? 15 * MINUTE : 60 * MINUTE;
}

/** How long a request waits for a refresh before answering with the stored data. */
const MAX_WAIT_MS = 3000;

/** After a failed refresh, wait this long before trying Cloudflare again. */
const RETRY_AFTER_MS = MINUTE;

interface Entry {
  dataset: Dataset<unknown>;
  checkedAt: number; // when we last got this data from Cloudflare (ms)
}

const memory = new Map<string, Entry>();
const refreshing = new Map<string, Promise<void>>();

export function getPairs(layer: Layer, range: DateRange) {
  return getDataset(pairsKey(layer), range, () => getLatestPairs(layer, range));
}

export function getLocations(layer: Layer, role: LocationRole, range: DateRange) {
  return getDataset(locationsKey(layer, role), range, () => getLatestLocations(layer, role, range));
}

/** Returns the newest data for a dataset, or null if there is none even after fetching. */
async function getDataset<T>(
  key: DatasetKey,
  range: DateRange,
  readDb: () => Promise<Dataset<T> | null>,
): Promise<Dataset<T> | null> {
  const id = `${key}:${range}`;

  if (!memory.has(id)) {
    // First request since the server started: load from the database.
    const stored = await readDb();
    if (stored) {
      memory.set(id, { dataset: stored, checkedAt: Date.parse(stored.meta.fetchedAt) });
    } else {
      // Nothing stored yet: fetch from Cloudflare now and wait for it.
      await refresh(key, range, readDb);
    }
  }

  const entry = memory.get(id);
  if (!entry) return null;

  if (Date.now() - entry.checkedAt > freshForMs(range)) {
    // Refresh, but don't make the visitor wait more than MAX_WAIT_MS.
    await Promise.race([refresh(key, range, readDb), wait(MAX_WAIT_MS)]);
  }

  // Read again: the refresh may have replaced the data.
  const latest = memory.get(id) ?? entry;
  // "fetchedAt" tells the client when we last got this data from Cloudflare.
  const { meta, data } = latest.dataset as Dataset<T>;
  return { meta: { ...meta, fetchedAt: new Date(latest.checkedAt).toISOString() }, data };
}

/** Refreshes one dataset from Cloudflare. Only one refresh per dataset runs at a time. */
function refresh<T>(
  key: DatasetKey,
  range: DateRange,
  readDb: () => Promise<Dataset<T> | null>,
): Promise<void> {
  const id = `${key}:${range}`;
  const running = refreshing.get(id);
  if (running) return running;

  const promise = (async () => {
    try {
      const result = await runIngestion([{ key, range }], 'on-demand');
      if (result.status !== 'success') throw new Error('Cloudflare fetch failed');
      const dataset = await readDb();
      if (dataset) memory.set(id, { dataset, checkedAt: Date.now() });
    } catch (err) {
      console.warn(`[refresh] ${id} failed:`, err instanceof Error ? err.message : err);
      // Keep serving the old data, and try again after RETRY_AFTER_MS.
      const entry = memory.get(id);
      if (entry) entry.checkedAt = Date.now() - freshForMs(range) + RETRY_AFTER_MS;
    } finally {
      refreshing.delete(id);
    }
  })();

  refreshing.set(id, promise);
  return promise;
}

function wait(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms).unref());
}

/** Forgets everything in memory (used by tests). */
export function clearMemory() {
  memory.clear();
  refreshing.clear();
}
