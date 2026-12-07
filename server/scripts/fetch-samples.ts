/**
 * One-off data check (v0.1): call each Cloudflare Radar attack endpoint once and save
 * the raw JSON body to docs/sample-responses/<key>.json.
 *
 * The token is sent only in the Authorization header. It is never written to disk or logged.
 *
 * Usage: npm run fetch-samples
 */
import { mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  ENDPOINTS,
  RADAR_BASE_URL as BASE_URL,
  datasetParams,
} from '../src/cloudflare/endpoints.js';
import { loadConfig } from '../src/config.js';

const TIMEOUT_MS = 10_000;

// Samples stay small (25 rows); the app itself fetches Radar's maximum.
const PARAMS = datasetParams('7d', 25);

const here = path.dirname(fileURLToPath(import.meta.url));
const outDir = path.resolve(here, '../../docs/sample-responses');

interface ManifestEntry {
  key: string;
  url: string; // no token: auth goes in a header
  httpStatus: number | null;
  ok: boolean;
  fetchedAt: string;
  error?: string;
}

async function main() {
  const { CLOUDFLARE_API_TOKEN } = loadConfig();
  await mkdir(outDir, { recursive: true });

  const manifest: ManifestEntry[] = [];

  for (const [key, endpoint] of Object.entries(ENDPOINTS)) {
    const url = `${BASE_URL}${endpoint.path}?${new URLSearchParams(PARAMS)}`;
    const fetchedAt = new Date().toISOString();
    try {
      const res = await fetch(url, {
        headers: { Authorization: `Bearer ${CLOUDFLARE_API_TOKEN}` },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      const body: unknown = await res.json();
      await writeFile(path.join(outDir, `${key}.json`), JSON.stringify(body, null, 2) + '\n');
      manifest.push({ key, url, httpStatus: res.status, ok: res.ok, fetchedAt });
      console.log(`${res.ok ? 'OK  ' : 'FAIL'} ${key} (HTTP ${res.status})`);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      manifest.push({ key, url, httpStatus: null, ok: false, fetchedAt, error: message });
      console.log(`FAIL ${key} (${message})`);
    }
  }

  await writeFile(path.join(outDir, '_manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

  const failed = manifest.filter((m) => !m.ok).length;
  console.log(`\nSaved to ${outDir} (${manifest.length - failed}/${manifest.length} succeeded)`);
  if (failed > 0) process.exitCode = 1;
}

main().catch((err: unknown) => {
  console.error(err instanceof Error ? err.message : err);
  process.exitCode = 1;
});
