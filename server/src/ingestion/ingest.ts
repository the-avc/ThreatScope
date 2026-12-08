import { createHash } from 'node:crypto';
import type { RadarGet } from '../cloudflare/client.js';
import {
  DATE_RANGES,
  ENDPOINTS,
  datasetParams,
  type DatasetKey,
  type DateRange,
} from '../cloudflare/endpoints.js';
import { parseLocations, parsePairs } from '../cloudflare/parsers.js';
import { prisma } from '../db/prisma.js';
import type { LocationObservation, PairObservation, SourceMeta } from '../types/models.js';

/** Every dataset with every date range: 6 × 6 = 36 jobs. */
export const JOBS = (Object.keys(ENDPOINTS) as DatasetKey[]).flatMap((key) =>
  DATE_RANGES.map((range) => ({ key, range })),
);

/** How many Cloudflare calls run at the same time. */
const BATCH_SIZE = 3;

/**
 * Fetches all 36 datasets from Cloudflare and stores the ones that changed.
 * A failed dataset is logged and skipped; the others are still stored.
 */
export async function runIngestion(radarGet: RadarGet) {
  const run = await prisma.ingestionRun.create({ data: { status: 'running' } });

  let stored = 0;
  let unchanged = 0;
  const errors: string[] = [];

  for (let i = 0; i < JOBS.length; i += BATCH_SIZE) {
    const batch = JOBS.slice(i, i + BATCH_SIZE);
    await Promise.all(
      batch.map(async ({ key, range }) => {
        try {
          const result = await ingestDataset(radarGet, run.id, key, range);
          if (result === 'stored') stored++;
          else unchanged++;
          console.log(`[ingest] ${key}:${range} ${result}`);
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          errors.push(`${key}:${range}: ${message}`);
          console.log(`[ingest] ${key}:${range} FAILED ${message}`);
        }
      }),
    );
  }

  let status = 'success';
  if (errors.length === JOBS.length) status = 'failed';
  else if (errors.length > 0) status = 'partial';

  await prisma.ingestionRun.update({
    where: { id: run.id },
    data: { status, finishedAt: new Date(), errorSummary: errors.join('\n') || null },
  });

  return { runId: run.id, status, stored, unchanged, failed: errors.length };
}

/** Fetches one dataset from Cloudflare, validates it, and stores it if it changed. */
async function ingestDataset(radarGet: RadarGet, runId: number, key: DatasetKey, range: DateRange) {
  const endpoint = ENDPOINTS[key];
  const payload = await radarGet(endpoint.path, datasetParams(range));
  const fetchedAt = new Date().toISOString();
  const base = { runId, key, range, layer: endpoint.layer, payload };

  if ('role' in endpoint) {
    const { meta, data } = parseLocations(payload, endpoint.layer, endpoint.role, fetchedAt);
    return saveSnapshot({ ...base, meta, hash: contentHash(range, meta, data), locations: data });
  }

  const { meta, data } = parsePairs(payload, endpoint.layer, fetchedAt);
  return saveSnapshot({ ...base, meta, hash: contentHash(range, meta, data), pairs: data });
}

interface NewSnapshot {
  runId: number;
  key: DatasetKey;
  range: DateRange;
  layer: string;
  payload: unknown;
  meta: SourceMeta;
  hash: string;
  pairs?: PairObservation[];
  locations?: LocationObservation[];
}

/** Saves a snapshot with its rows, unless the same data (same hash) is already stored. */
async function saveSnapshot(s: NewSnapshot): Promise<'stored' | 'unchanged'> {
  const existing = await prisma.datasetSnapshot.findUnique({
    where: { datasetKey_contentHash: { datasetKey: s.key, contentHash: s.hash } },
  });
  if (existing) return 'unchanged';

  // One `create` saves the snapshot and all its rows together (all or nothing).
  await prisma.datasetSnapshot.create({
    data: {
      runId: s.runId,
      datasetKey: s.key,
      dateRange: s.range,
      layer: s.layer,
      dateStart: s.meta.dateStart,
      dateEnd: s.meta.dateEnd,
      lastUpdated: s.meta.lastUpdated,
      normalization: s.meta.normalization,
      units: s.meta.units,
      confidenceInfo: (s.meta.confidenceInfo as object | null) ?? undefined,
      payload: s.payload as object,
      contentHash: s.hash,
      fetchedAt: s.meta.fetchedAt,
      pairs: s.pairs && {
        createMany: {
          data: s.pairs.map((p) => ({
            rank: p.rank,
            originCode: p.originCode,
            originName: p.originName,
            targetCode: p.targetCode,
            targetName: p.targetName,
            value: p.value,
          })),
        },
      },
      locations: s.locations && {
        createMany: {
          data: s.locations.map((l) => ({
            role: l.role,
            rank: l.rank,
            code: l.code,
            name: l.name,
            value: l.value,
          })),
        },
      },
    },
  });
  return 'stored';
}

/**
 * A SHA-256 fingerprint of the data: the rows, Cloudflare's lastUpdated and the date window.
 * Our own fetch time is left out, so fetching unchanged data gives the same fingerprint.
 */
export function contentHash(range: DateRange, meta: SourceMeta, rows: unknown[]): string {
  const content = {
    range,
    dateStart: meta.dateStart,
    dateEnd: meta.dateEnd,
    lastUpdated: meta.lastUpdated,
    rows,
  };
  return createHash('sha256').update(JSON.stringify(content)).digest('hex');
}
