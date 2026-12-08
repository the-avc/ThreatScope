// `npm run ingest`: fetch all datasets from Cloudflare once, store them, then exit.
import { createRadarClient } from '../src/cloudflare/client.js';
import { loadConfig } from '../src/config.js';
import { prisma } from '../src/db/prisma.js';
import { runIngestion } from '../src/ingestion/ingest.js';

const { CLOUDFLARE_API_TOKEN } = loadConfig();

try {
  const result = await runIngestion(createRadarClient({ token: CLOUDFLARE_API_TOKEN }));
  console.log(
    `[ingest] run #${result.runId} ${result.status}: ` +
      `${result.stored} stored, ${result.unchanged} unchanged, ${result.failed} failed`,
  );
  if (result.status === 'failed') process.exitCode = 1;
} catch (err) {
  console.error('[ingest] run failed:', err instanceof Error ? err.message : err);
  process.exitCode = 1;
} finally {
  await prisma.$disconnect();
}
