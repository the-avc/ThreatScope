// `npm run ingest`: fetch all datasets from Cloudflare once, store them, clean up, then exit.
import { prisma } from '../src/db/prisma.js';
import { ALL_JOBS, deleteOldSnapshots, runIngestion } from '../src/ingestion/ingest.js';

try {
  const result = await runIngestion(ALL_JOBS, 'manual');
  console.log(
    `[ingest] run #${result.runId} ${result.status}: ` +
      `${result.stored} stored, ${result.unchanged} unchanged, ${result.failed} failed`,
  );
  await deleteOldSnapshots();
  if (result.status === 'failed') process.exitCode = 1;
} catch (err) {
  console.error('[ingest] run failed:', err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
