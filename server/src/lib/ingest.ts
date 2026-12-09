import { createHash } from 'node:crypto';
import { Prisma } from '../generated/prisma/client.js';
import type { DateRange, LocationObservation, PairObservation, SourceMeta } from '../types.js';
import {
  DATASETS,
  DATE_RANGES,
  parseLocations,
  parsePairs,
  radarGet,
  type DatasetKey,
} from './cloudflare.js';
import { prisma } from './db.js';

export interface Job {
  key: DatasetKey;
  range: DateRange;
}

// Every dataset with every date range: 6 × 6 = 36 jobs
export const ALL_JOBS: Job[] = (Object.keys(DATASETS) as DatasetKey[]).flatMap((key) =>
  DATE_RANGES.map((range) => ({ key, range })),
);

// Snapshots older than this are deleted by the cleanup
const KEEP_DAYS = 7;

// How many Cloudflare calls run at the same time
const BATCH_SIZE = 3;

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

// Fetch these datasets from Cloudflare and store the ones that changed.
// A failed dataset is logged and skipped; the others are still stored.
// trigger says why the run happened: "manual", "daily" or "on-demand".
export async function runIngestion(jobs: Job[], trigger: string) {
  const run = await prisma.ingestionRun.create({ data: { status: 'running', trigger } });

  let stored = 0;
  let unchanged = 0;
  const errors: string[] = [];

  for (let i = 0; i < jobs.length; i += BATCH_SIZE) {
    const batch = jobs.slice(i, i + BATCH_SIZE);
    await Promise.all(
      batch.map(async ({ key, range }) => {
        try {
          const result = await ingestDataset(run.id, key, range);
          if (result === 'stored') stored++;
          else unchanged++;
          console.log(`[ingest] ${key}:${range} ${result}`);
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          errors.push(`${key}:${range}: ${message}`);
          console.log(`[ingest] ${key}:${range} FAILED ${message}`);
        }
      }),
    );
  }

  let status = 'success';
  if (errors.length === jobs.length) status = 'failed';
  else if (errors.length > 0) status = 'partial';

  await prisma.ingestionRun.update({
    where: { id: run.id },
    data: { status, finishedAt: new Date(), errorSummary: errors.join('\n') || null },
  });

  return { runId: run.id, status, stored, unchanged, failed: errors.length };
}

// Fetch one dataset, check it, and save it unless the same data is already stored
async function ingestDataset(runId: number, key: DatasetKey, range: DateRange) {
  const { path, layer, role } = DATASETS[key];
  const payload = await radarGet(path, range);
  const fetchedAt = new Date().toISOString();

  let meta: SourceMeta;
  let pairs: PairObservation[] | undefined;
  let locations: LocationObservation[] | undefined;
  if (role) {
    ({ meta, data: locations } = parseLocations(payload, layer, role, fetchedAt));
  } else {
    ({ meta, data: pairs } = parsePairs(payload, layer, fetchedAt));
  }
  const hash = contentHash(range, meta, pairs ?? locations ?? []);

  const existing = await prisma.datasetSnapshot.findUnique({
    where: { datasetKey_contentHash: { datasetKey: key, contentHash: hash } },
  });
  if (existing) return 'unchanged';

  // One create saves the snapshot and all its rows together (all or nothing)
  try {
    await prisma.datasetSnapshot.create({
      data: {
        runId,
        datasetKey: key,
        dateRange: range,
        layer,
        dateStart: meta.dateStart,
        dateEnd: meta.dateEnd,
        lastUpdated: meta.lastUpdated,
        normalization: meta.normalization,
        units: meta.units,
        confidenceInfo: (meta.confidenceInfo as object | null) ?? undefined,
        payload: payload as object,
        contentHash: hash,
        fetchedAt: meta.fetchedAt,
        pairs: pairs && {
          createMany: {
            data: pairs.map((p) => ({
              rank: p.rank,
              originCode: p.originCode,
              originName: p.originName,
              targetCode: p.targetCode,
              targetName: p.targetName,
              value: p.value,
            })),
          },
        },
        locations: locations && {
          createMany: {
            data: locations.map((l) => ({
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
  } catch (error) {
    // Another run stored the exact same data a moment ago (datasetKey + contentHash is unique)
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      return 'unchanged';
    }
    throw error;
  }
  return 'stored';
}

// SHA-256 fingerprint of the rows, Cloudflare's lastUpdated and the date window.
// Our own fetch time is left out, so fetching unchanged data gives the same fingerprint.
export function contentHash(range: DateRange, meta: SourceMeta, rows: unknown[]) {
  const content = {
    range,
    dateStart: meta.dateStart,
    dateEnd: meta.dateEnd,
    lastUpdated: meta.lastUpdated,
    rows,
  };
  return createHash('sha256').update(JSON.stringify(content)).digest('hex');
}

// Delete snapshots older than KEEP_DAYS (their rows go with them), but always keep the newest
// snapshot of each dataset so the app never runs out of data. Old runs with no snapshots go too.
export async function deleteOldSnapshots() {
  const cutoff = new Date(Date.now() - KEEP_DAYS * DAY);

  const newest = await prisma.datasetSnapshot.findMany({
    distinct: ['datasetKey', 'dateRange'],
    orderBy: [{ datasetKey: 'asc' }, { dateRange: 'asc' }, { fetchedAt: 'desc' }],
    select: { id: true },
  });

  const snapshots = await prisma.datasetSnapshot.deleteMany({
    where: { fetchedAt: { lt: cutoff }, id: { notIn: newest.map((s) => s.id) } },
  });
  const runs = await prisma.ingestionRun.deleteMany({
    where: { startedAt: { lt: cutoff }, snapshots: { none: {} } },
  });

  console.log(
    `[cleanup] deleted ${snapshots.count} snapshots and ${runs.count} runs older than ${KEEP_DAYS} days`,
  );
}

// ---------- Daily refresh ----------
// Once a day: refresh all 36 datasets and clean up. Keeps data current when nobody visits and
// stops Supabase's free tier from pausing. Checked every hour against the database, so server
// restarts don't matter.

let dailyRunning = false;

export function startDailyRefresh() {
  void runDailyIfDue();
  setInterval(() => void runDailyIfDue(), HOUR);
}

async function runDailyIfDue() {
  if (dailyRunning) return;
  dailyRunning = true;
  try {
    const last = await prisma.ingestionRun.findFirst({
      where: { trigger: 'daily', status: { in: ['success', 'partial'] } },
      orderBy: { startedAt: 'desc' },
    });
    if (last && Date.now() - last.startedAt.getTime() < DAY) return;

    console.log('[daily] refreshing all datasets');
    const result = await runIngestion(ALL_JOBS, 'daily');
    console.log(
      `[daily] run #${result.runId} ${result.status}: ` +
        `${result.stored} stored, ${result.unchanged} unchanged, ${result.failed} failed`,
    );
    await deleteOldSnapshots();
  } catch (error) {
    console.error('[daily] failed:', error instanceof Error ? error.message : error);
  } finally {
    dailyRunning = false;
  }
}
