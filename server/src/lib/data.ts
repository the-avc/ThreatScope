import type {
  DateRange,
  LocationsData,
  PairsData,
  SourceMeta,
} from "../types.js";
import { DATASETS, sleep, type DatasetKey } from "./cloudflare.js";
import { prisma } from "./db.js";
import { runIngestion } from "./ingest.js";

// ============================================================================================
// How the API finds the data to answer a visitor ("on-demand refresh").
// The controllers call findDataset(); everything else in this file is a helper for it.
//
// 1. MEMORY FIRST. Answers come from a copy of the data kept in memory (a Map), so most requests
//    never touch the database or Cloudflare and come back in a few milliseconds.
//    The first request for a dataset after the server starts loads it from the database once.
//
// 2. REFRESH WHEN OLD. Each dataset has a freshness limit (15 or 60 minutes). If a request finds
//    the data older than that, it asks Cloudflare for new data (through lib/ingest.ts, which also
//    saves it in the database). The visitor waits at most 3 seconds: if Cloudflare is slower,
//    they get the data we have now, and the next visitor gets the new data.
//
// 3. NO VISITORS = NO CLOUDFLARE CALLS. Nothing refreshes on a timer here; the daily run in
//    lib/ingest.ts keeps things reasonably current when the site is quiet.
//
// Is keeping data in memory safe? Yes, here: the API runs on Render as ONE long-running Node
// process, so the Map stays alive between requests. The database is always the real store; the
// Map is only a fast copy. If Render puts the server to sleep, the Map is lost and simply gets
// filled again from the database. (On a serverless host such as Vercel Functions each request
// may land on a fresh, empty copy of the code, so this cache wouldn't help there.)
// ============================================================================================

const MINUTE = 60_000; // in milliseconds

const MAX_WAIT_MS = 3000; // how long a visitor waits for a refresh before getting the stored data
const RETRY_AFTER_MS = MINUTE; // after a failed refresh, wait this long before trying again

// How long data counts as fresh. Short windows (1, 7, 14 days) change faster than long ones.
function freshForMs(range: DateRange) {
  if (range === "1d" || range === "7d" || range === "14d") return 15 * MINUTE;
  return 60 * MINUTE;
}

// What we keep in memory for each dataset
interface CacheEntry {
  dataset: PairsData | LocationsData; // the data itself ("|" means "one or the other")
  checkedAt: number; // when we last got this data from Cloudflare (ms since 1970, like Date.now())
  nextRefreshAt: number; // after this time, the next request starts a refresh
}

// The memory. Keys look like "l7Pairs:7d".
// `new Map<string, CacheEntry>()` = a Map whose keys are strings and whose values are CacheEntry.
const cache = new Map<string, CacheEntry>();

// Refreshes that are running right now, by the same key. If 10 visitors arrive while a dataset
// is being refreshed, they all wait for that ONE refresh instead of starting 10 Cloudflare calls.
const refreshing = new Map<string, Promise<void>>();

// The newest data for one dataset + date range, or null if we have none (even after asking
// Cloudflare). This is what the controllers call.
export async function findDataset(
  key: DatasetKey,
  range: DateRange,
): Promise<PairsData | LocationsData | null> {
  const id = `${key}:${range}`;

  // Step 1: not in memory yet (first request since the server started)
  if (!cache.has(id)) {
    const stored = await readFromDb(key, range);
    if (stored) {
      // Found it in the database: keep a copy in memory
      const checkedAt = Date.parse(stored.meta.fetchedAt);
      cache.set(id, {
        dataset: stored,
        checkedAt,
        nextRefreshAt: checkedAt + freshForMs(range),
      });
    } else {
      // Nothing in the database either (brand-new database): fetch from Cloudflare and wait
      await refresh(key, range);
    }
  }

  // Step 2: still nothing? Then Cloudflare failed too. The controller answers 503.
  const entry = cache.get(id);
  if (!entry) return null;

  // Step 3: data is old → refresh it, but wait at most MAX_WAIT_MS.
  // Promise.race waits only for whichever finishes FIRST: the refresh, or the 3-second sleep.
  // If the sleep wins, the refresh keeps running in the background and fills the cache later.
  if (Date.now() > entry.nextRefreshAt) {
    await Promise.race([refresh(key, range), sleep(MAX_WAIT_MS)]);
  }

  // Step 4: answer with whatever is in memory now (the refresh may have just replaced it).
  // meta.fetchedAt is set to checkedAt, so the website can show "data fetched at ...".
  // (If Cloudflare had nothing new, the database snapshot is older, but we still checked just now.)
  const latest = cache.get(id) ?? entry;
  return {
    ...latest.dataset, // copy meta and data...
    meta: {
      ...latest.dataset.meta,
      fetchedAt: new Date(latest.checkedAt).toISOString(),
    }, // ...but replace fetchedAt
  };
}

// Start a refresh of one dataset, or join the one already running for it.
function refresh(key: DatasetKey, range: DateRange): Promise<void> {
  const id = `${key}:${range}`;

  const running = refreshing.get(id);
  if (running) return running; // already running: wait for that one

  // .finally(...) runs when the refresh is over, whether it worked or not
  const promise = refreshNow(key, range).finally(() => refreshing.delete(id));
  refreshing.set(id, promise);
  return promise;
}

// Fetch one dataset from Cloudflare, save it (runIngestion does that), then update the memory.
// Never throws: if anything fails we log it and keep serving the old data.
async function refreshNow(key: DatasetKey, range: DateRange) {
  const id = `${key}:${range}`;
  try {
    const result = await runIngestion([{ key, range }], "on-demand");
    if (result.status !== "success") throw new Error("Cloudflare fetch failed");

    // Read it back from the database so memory holds exactly what is stored
    const dataset = await readFromDb(key, range);
    if (dataset) {
      const now = Date.now();
      cache.set(id, {
        dataset,
        checkedAt: now,
        nextRefreshAt: now + freshForMs(range),
      });
    }
  } catch (error) {
    console.warn(`[refresh] ${id} failed:`, String(error));
    // Keep the old data, but don't retry on every request: try again in RETRY_AFTER_MS
    const entry = cache.get(id);
    if (entry) entry.nextRefreshAt = Date.now() + RETRY_AFTER_MS;
  }
}

// The newest saved snapshot of a dataset, in the same shape the API sends (types.ts),
// with its rows sorted by rank (1 = biggest). Returns null if nothing is saved.
async function readFromDb(
  key: DatasetKey,
  range: DateRange,
): Promise<PairsData | LocationsData | null> {
  // One query: the newest snapshot plus its rows (include = "also load these related rows")
  const snapshot = await prisma.datasetSnapshot.findFirst({
    where: { datasetKey: key, dateRange: range },
    orderBy: { fetchedAt: "desc" }, // newest first; findFirst takes the first one
    include: {
      pairs: { orderBy: { rank: "asc" } },
      locations: { orderBy: { rank: "asc" } },
    },
  });
  if (!snapshot) return null;

  // The database gives back Date objects; the API sends ISO text such as "2026-12-08T10:00:00.000Z".
  // units and confidenceInfo are JSON columns: Prisma only knows they hold "some JSON", so "as"
  // tells TypeScript the shape. We saved them ourselves (after checking), so we know it's right.
  const meta: SourceMeta = {
    dateStart: snapshot.dateStart.toISOString(),
    dateEnd: snapshot.dateEnd.toISOString(),
    lastUpdated: snapshot.lastUpdated.toISOString(),
    normalization: snapshot.normalization,
    units: snapshot.units as SourceMeta["units"],
    confidenceInfo: snapshot.confidenceInfo as SourceMeta["confidenceInfo"],
    fetchedAt: snapshot.fetchedAt.toISOString(),
  };

  // layer and role come from the dataset's name (e.g. l7Origins → L7, origin)
  const { layer, role } = DATASETS[key];

  // A country list (origins or targets)
  if (role) {
    const data = snapshot.locations.map((row) => ({
      layer,
      role,
      code: row.code,
      name: row.name,
      value: row.value,
      rank: row.rank,
    }));
    return { meta, data };
  }

  // A pairs list (origin → target)
  const data = snapshot.pairs.map((row) => ({
    layer,
    originCode: row.originCode,
    originName: row.originName,
    targetCode: row.targetCode,
    targetName: row.targetName,
    value: row.value,
    rank: row.rank,
  }));
  return { meta, data };
}

// Forget everything in memory (the tests use this to start each test clean)
export function clearMemory() {
  cache.clear();
  refreshing.clear();
}
