import { prisma } from '../db/prisma.js';
import { ALL_JOBS, deleteOldSnapshots, runIngestion } from './ingest.js';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;

let running = false;

/**
 * Once a day, refresh all 36 datasets and delete old snapshots.
 * This keeps the data current even when nobody visits, and stops Supabase's free
 * tier from pausing the project. We check every hour whether a day has passed since
 * the last successful daily run (checking the database, so server restarts don't matter).
 */
export function startDailyRefresh() {
  void runIfDue();
  setInterval(() => void runIfDue(), HOUR);
}

async function runIfDue() {
  if (running) return;
  running = true;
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
  } catch (err) {
    console.error('[daily] failed:', err instanceof Error ? err.message : err);
  } finally {
    running = false;
  }
}
