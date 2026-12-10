// npm run ingest: fetch all datasets from Cloudflare once, store them, clean up, then exit
import { prisma } from "../src/lib/db.js";
import {
  ALL_JOBS,
  deleteOldSnapshots,
  runIngestion,
} from "../src/lib/ingest.js";

try {
  const result = await runIngestion(ALL_JOBS, "manual");
  console.log(
    `[ingest] run #${result.runId} ${result.status}: ` +
      `${result.stored} stored, ${result.unchanged} unchanged, ${result.failed} failed`,
  );
  await deleteOldSnapshots();
  if (result.status === "failed") process.exitCode = 1;
} catch (error) {
  console.error("[ingest] run failed:", String(error));
  process.exitCode = 1;
} finally {
  // Close the database connection so the script can exit
  await prisma.$disconnect();
}
