import type { DateRange, Layer, LocationsData, PairsData, Role, SourceMeta } from '../types.js';
import { DATASETS, datasetKey, type DatasetKey } from './cloudflare.js';
import { prisma } from './db.js';
import { runIngestion } from './ingest.js';

// How the API gets its data ("on-demand refresh"):
// 1. Requests are answered from memory, so they are fast (no database trip).
// 2. If the data is older than its freshness limit, that one dataset is refreshed from
//    Cloudflare. We wait up to 3 seconds for it; if Cloudflare is slower, the visitor gets the
//    stored data now and the new data on their next request.
// 3. Nobody visiting means nothing is refreshed (the daily run still keeps things current).

const MINUTE = 60_000;

// How long a request waits for a refresh before answering with the stored data
const MAX_WAIT_MS = 3000;

// After a failed refresh, wait this long before trying Cloudflare again
const RETRY_AFTER_MS = MINUTE;

// How long data counts as fresh: short windows change faster than long ones
export function freshForMs(range: DateRange) {
  return ['1d', '7d', '14d'].includes(range) ? 15 * MINUTE : 60 * MINUTE;
}

// key "l7Pairs:7d" → the data, and when we last got it from Cloudflare (ms)
const memory = new Map<string, { dataset: PairsData | LocationsData; checkedAt: number }>();
// key → the refresh that is running now, so only one runs per dataset
const refreshing = new Map<string, Promise<void>>();

export async function findPairs(layer: Layer, range: DateRange) {
  return (await findDataset(datasetKey(layer), range)) as PairsData | null;
}

export async function findLocations(layer: Layer, role: Role, range: DateRange) {
  return (await findDataset(datasetKey(layer, role), range)) as LocationsData | null;
}

// The newest data for a dataset, or null if there is none even after asking Cloudflare
async function findDataset(key: DatasetKey, range: DateRange) {
  const id = `${key}:${range}`;

  if (!memory.has(id)) {
    // First request since the server started: load from the database
    const stored = await readFromDb(key, range);
    if (stored) {
      memory.set(id, { dataset: stored, checkedAt: Date.parse(stored.meta.fetchedAt) });
    } else {
      // Nothing stored yet: fetch from Cloudflare now and wait for it
      await refresh(key, range);
    }
  }

  const entry = memory.get(id);
  if (!entry) return null;

  if (Date.now() - entry.checkedAt > freshForMs(range)) {
    // Refresh, but don't make the visitor wait more than MAX_WAIT_MS
    await Promise.race([refresh(key, range), wait(MAX_WAIT_MS)]);
  }

  // Read again: the refresh may have replaced the data.
  // fetchedAt tells the client when we last got this data from Cloudflare.
  const latest = memory.get(id) ?? entry;
  const { meta, data } = latest.dataset;
  return { meta: { ...meta, fetchedAt: new Date(latest.checkedAt).toISOString() }, data };
}

// Refresh one dataset from Cloudflare (only one refresh per dataset at a time)
function refresh(key: DatasetKey, range: DateRange) {
  const id = `${key}:${range}`;
  const running = refreshing.get(id);
  if (running) return running;

  const promise = (async () => {
    try {
      const result = await runIngestion([{ key, range }], 'on-demand');
      if (result.status !== 'success') throw new Error('Cloudflare fetch failed');
      const dataset = await readFromDb(key, range);
      if (dataset) memory.set(id, { dataset, checkedAt: Date.now() });
    } catch (error) {
      console.warn(`[refresh] ${id} failed:`, error instanceof Error ? error.message : error);
      // Keep serving the old data, and try again after RETRY_AFTER_MS
      const entry = memory.get(id);
      if (entry) entry.checkedAt = Date.now() - freshForMs(range) + RETRY_AFTER_MS;
    } finally {
      refreshing.delete(id);
    }
  })();

  refreshing.set(id, promise);
  return promise;
}

// The newest stored snapshot of a dataset, with its rows in rank order
async function readFromDb(key: DatasetKey, range: DateRange) {
  const snapshot = await prisma.datasetSnapshot.findFirst({
    where: { datasetKey: key, dateRange: range },
    orderBy: { fetchedAt: 'desc' },
    include: { pairs: { orderBy: { rank: 'asc' } }, locations: { orderBy: { rank: 'asc' } } },
  });
  if (!snapshot) return null;

  const meta: SourceMeta = {
    dateStart: snapshot.dateStart.toISOString(),
    dateEnd: snapshot.dateEnd.toISOString(),
    lastUpdated: snapshot.lastUpdated.toISOString(),
    normalization: snapshot.normalization,
    units: snapshot.units as SourceMeta['units'],
    confidenceInfo: snapshot.confidenceInfo as SourceMeta['confidenceInfo'],
    fetchedAt: snapshot.fetchedAt.toISOString(),
  };
  const { layer, role } = DATASETS[key];

  if (role) {
    const data = snapshot.locations.map((row) => ({
      layer,
      role,
      code: row.code,
      name: row.name,
      value: row.value,
      rank: row.rank,
    }));
    return { meta, data } as LocationsData;
  }

  const data = snapshot.pairs.map((row) => ({
    layer,
    originCode: row.originCode,
    originName: row.originName,
    targetCode: row.targetCode,
    targetName: row.targetName,
    value: row.value,
    rank: row.rank,
  }));
  return { meta, data } as PairsData;
}

function wait(ms: number) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms).unref());
}

// Forget everything in memory (used by tests)
export function clearMemory() {
  memory.clear();
  refreshing.clear();
}
