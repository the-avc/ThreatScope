import { createHash } from "node:crypto";
import { Prisma } from "../generated/prisma/client.js";
import type {
  DateRange,
  LocationObservation,
  PairObservation,
  SourceMeta,
} from "../types.js";
import {
  DATASET_KEYS,
  DATASETS,
  DATE_RANGES,
  parseLocations,
  parsePairs,
  radarGet,
  type DatasetKey,
} from "./cloudflare.js";
import { prisma } from "./db.js";

// ============================================================================================
// "Ingest" = fetch data from Cloudflare and save it in our database (Supabase Postgres).
//
//   runIngestion(jobs)    fetch + save a list of datasets, and log the run in IngestionRun
//   deleteOldSnapshots()  remove data older than 7 days
//   startDailyRefresh()   once a day: fetch all 36 datasets, then clean up
//
// Who calls runIngestion?
//   - lib/data.ts, when a visitor needs fresher data (trigger "on-demand", 1 dataset)
//   - the daily refresh below                       (trigger "daily",     all 36)
//   - `npm run ingest` (scripts/ingest.ts)          (trigger "manual",    all 36)
//
// Tables (see prisma/schema.prisma):
//   IngestionRun        one row per run (when, why, did it work)
//   DatasetSnapshot     one row per saved Cloudflare reply (one dataset + one date range)
//   PairObservation     the origin → target rows of a pairs snapshot
//   LocationObservation the country rows of an origins/targets snapshot
// ============================================================================================

// One piece of work: "fetch this dataset for this date range"
export interface Job {
  key: DatasetKey;
  range: DateRange;
}

// Every dataset with every date range: 6 × 6 = 36 jobs
export const ALL_JOBS: Job[] = [];
for (const key of DATASET_KEYS) {
  for (const range of DATE_RANGES) {
    ALL_JOBS.push({ key, range });
  }
}

const KEEP_DAYS = 7; // snapshots older than this are deleted by the cleanup
const BATCH_SIZE = 3; // how many Cloudflare calls run at the same time (be gentle with their API)

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

// Fetch these datasets from Cloudflare and save the ones that changed.
// A failed dataset is logged and skipped; the others are still saved.
// trigger says why the run happened: "manual", "daily" or "on-demand".
export async function runIngestion(jobs: Job[], trigger: string) {
  // 1. Record that a run has started (status "running" until we finish)
  const run = await prisma.ingestionRun.create({
    data: { status: "running", trigger },
  });

  let stored = 0; // saved as a new snapshot
  let unchanged = 0; // Cloudflare had nothing new, so nothing was saved
  const errors: string[] = [];

  // 2. Work through the jobs 3 at a time: start 3, wait for all 3 to finish, then the next 3.
  //    (Promise.all waits for every promise in the list.)
  for (let i = 0; i < jobs.length; i += BATCH_SIZE) {
    const batch = jobs.slice(i, i + BATCH_SIZE);

    await Promise.all(
      batch.map(async (job) => {
        const name = `${job.key}:${job.range}`; // e.g. "l7Pairs:7d", used in logs
        try {
          const result = await ingestDataset(run.id, job.key, job.range);
          if (result === "stored") stored++;
          else unchanged++;
          console.log(`[ingest] ${name} ${result}`);
        } catch (error) {
          // One failed dataset must not stop the others: note it and carry on
          errors.push(`${name}: ${String(error)}`);
          console.log(`[ingest] ${name} FAILED ${String(error)}`);
        }
      }),
    );
  }

  // 3. Work out how the run went and save that on the IngestionRun row
  let status = "success";
  if (errors.length === jobs.length)
    status = "failed"; // nothing worked
  else if (errors.length > 0) status = "partial"; // some worked

  await prisma.ingestionRun.update({
    where: { id: run.id },
    data: {
      status,
      finishedAt: new Date(),
      errorSummary: errors.length > 0 ? errors.join("\n") : null,
    },
  });

  return { runId: run.id, status, stored, unchanged, failed: errors.length };
}

// Fetch one dataset, check it, and save it unless the exact same data is already saved.
// Returns 'stored' or 'unchanged'. Throws if Cloudflare fails or the reply looks wrong.
async function ingestDataset(runId: number, key: DatasetKey, range: DateRange) {
  const { path, layer, role } = DATASETS[key];

  // 1. Ask Cloudflare (radarGet retries by itself on temporary problems)
  const reply = await radarGet(path, range);
  const fetchedAt = new Date().toISOString();

  // 2. Check the reply and turn it into our own shape.
  //    A dataset is either a pairs list (no role) or a country list (role = origin/target).
  let meta: SourceMeta;
  let pairs: PairObservation[] = [];
  let locations: LocationObservation[] = [];
  if (role) {
    const result = parseLocations(reply, layer, role, fetchedAt);
    meta = result.meta;
    locations = result.data;
  } else {
    const result = parsePairs(reply, layer, fetchedAt);
    meta = result.meta;
    pairs = result.data;
  }

  // 3. Skip saving if we already have this exact data.
  //    contentHash is a fingerprint of the data; the database allows each
  //    (datasetKey, contentHash) only once, so this lookup is fast.
  const hash = contentHash(range, meta, role ? locations : pairs);
  const existing = await prisma.datasetSnapshot.findUnique({
    where: { datasetKey_contentHash: { datasetKey: key, contentHash: hash } },
  });
  if (existing) return "unchanged";

  // 4. Save the snapshot and all its rows with ONE create call. Prisma runs it as a single
  //    database transaction: either everything is saved, or nothing is.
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
        // Json columns: Prisma wants a plain object here. "as object" tells TypeScript that
        // these values (already checked by Zod) are fine to store as JSON.
        // undefined = "leave the column empty (null)".
        confidenceInfo: (meta.confidenceInfo as object | null) ?? undefined,
        payload: reply as object, // Cloudflare's full reply, kept as received (a backup/audit copy)
        contentHash: hash,
        fetchedAt: meta.fetchedAt,

        // The rows. Only one of these lists is used: pairs for a pairs dataset, locations for
        // a country dataset. undefined tells Prisma "don't create anything here".
        pairs: role
          ? undefined
          : {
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
        locations: role
          ? {
              createMany: {
                data: locations.map((l) => ({
                  role: l.role,
                  rank: l.rank,
                  code: l.code,
                  name: l.name,
                  value: l.value,
                })),
              },
            }
          : undefined,
      },
    });
  } catch (error) {
    // P2002 is Prisma's code for "this would break a unique rule". Here it means another run
    // (say the daily run and a visitor's refresh at the same moment) saved the exact same
    // data a moment ago, between our check in step 3 and this save. That's fine, not an error.
    if (
      error instanceof Prisma.PrismaClientKnownRequestError &&
      error.code === "P2002"
    ) {
      return "unchanged";
    }
    throw error;
  }
  return "stored";
}

// A SHA-256 fingerprint of the data: the date range, Cloudflare's window and lastUpdated, and the
// rows. Same data in → same 64-character text out. Our own fetch time is left out on purpose,
// so fetching unchanged data again gives the same fingerprint and is not saved twice.
export function contentHash(
  range: DateRange,
  meta: SourceMeta,
  rows: unknown[],
) {
  const content = {
    range,
    dateStart: meta.dateStart,
    dateEnd: meta.dateEnd,
    lastUpdated: meta.lastUpdated,
    rows,
  };
  return createHash("sha256").update(JSON.stringify(content)).digest("hex");
}

// Delete snapshots older than KEEP_DAYS. Their rows go with them (onDelete: Cascade in the schema).
// The newest snapshot of each dataset is always kept, so the app never runs out of data even if
// Cloudflare has been failing for a week. Old runs that no longer have any snapshots go too.
export async function deleteOldSnapshots() {
  const cutoff = new Date(Date.now() - KEEP_DAYS * DAY);

  // The newest snapshot of each (dataset, range).
  // distinct keeps the FIRST row of each (datasetKey, dateRange) group, and the orderBy
  // puts the newest first inside each group, so we get the newest one of each.
  const newest = await prisma.datasetSnapshot.findMany({
    distinct: ["datasetKey", "dateRange"],
    orderBy: [
      { datasetKey: "asc" },
      { dateRange: "asc" },
      { fetchedAt: "desc" },
    ],
    select: { id: true },
  });
  const keepIds = newest.map((snapshot) => snapshot.id);

  const snapshots = await prisma.datasetSnapshot.deleteMany({
    where: { fetchedAt: { lt: cutoff }, id: { notIn: keepIds } }, // lt = "less than" (older than)
  });
  const runs = await prisma.ingestionRun.deleteMany({
    where: { startedAt: { lt: cutoff }, snapshots: { none: {} } }, // none: {} = has no snapshots
  });

  console.log(
    `[cleanup] deleted ${snapshots.count} snapshots and ${runs.count} runs older than ${KEEP_DAYS} days`,
  );
}

// ---------- Daily refresh ----------
// Once a day: refresh all 36 datasets and clean up. This keeps data current when nobody visits,
// and the daily database activity stops Supabase's free tier from pausing the project.
//
// We check every hour whether a run is due, by looking up the last daily run in the database.
// Because the "last run" time lives in the database (not in memory), restarts don't matter: when
// Render wakes the server up after sleeping, the first check runs straight away.

let dailyRunning = false; // stops two daily runs overlapping if one takes longer than an hour

export function startDailyRefresh() {
  void runDailyIfDue(); // check now (`void` = start it, we don't wait for it)
  setInterval(() => void runDailyIfDue(), HOUR); // and then every hour
}

async function runDailyIfDue() {
  if (dailyRunning) return;
  dailyRunning = true;
  try {
    const last = await prisma.ingestionRun.findFirst({
      where: { trigger: "daily", status: { in: ["success", "partial"] } },
      orderBy: { startedAt: "desc" },
    });
    // Last good daily run was less than a day ago: nothing to do
    if (last && Date.now() - last.startedAt.getTime() < DAY) return;

    console.log("[daily] refreshing all datasets");
    const result = await runIngestion(ALL_JOBS, "daily");
    console.log(
      `[daily] run #${result.runId} ${result.status}: ` +
        `${result.stored} stored, ${result.unchanged} unchanged, ${result.failed} failed`,
    );
    await deleteOldSnapshots();
  } catch (error) {
    console.error("[daily] failed:", String(error));
  } finally {
    dailyRunning = false; // runs whether the try worked or not
  }
}
