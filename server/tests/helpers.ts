import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import type { LocationsData, PairsData } from '../src/types.js';

const fixturesDir = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures');

// A saved real Cloudflare response (a fresh copy each call, so tests can change it)
// eslint-disable-next-line @typescript-eslint/no-explicit-any
export function fixture(name: string): any {
  return JSON.parse(readFileSync(path.join(fixturesDir, `${name}.json`), 'utf8'));
}

// What prisma.datasetSnapshot.findFirst returns for this data (dates as Date objects)
export function snapshotRow({ meta, data }: PairsData | LocationsData) {
  return {
    dateStart: new Date(meta.dateStart),
    dateEnd: new Date(meta.dateEnd),
    lastUpdated: new Date(meta.lastUpdated),
    normalization: meta.normalization,
    units: meta.units,
    confidenceInfo: meta.confidenceInfo,
    fetchedAt: new Date(meta.fetchedAt),
    pairs: data.filter((row) => 'originCode' in row),
    locations: data.filter((row) => 'code' in row),
  };
}
