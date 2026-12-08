import { locationsKey, pairsKey, type DateRange } from '../cloudflare/endpoints.js';
import type {
  Dataset,
  Layer,
  LocationObservation,
  LocationRole,
  PairObservation,
  SourceMeta,
} from '../types/models.js';
import { prisma } from './prisma.js';

// Read queries used by the API routes. Each returns the newest stored snapshot,
// or null if nothing has been stored yet for that dataset and range.

export async function getLatestPairs(
  layer: Layer,
  range: DateRange,
): Promise<Dataset<PairObservation> | null> {
  const snapshot = await prisma.datasetSnapshot.findFirst({
    where: { datasetKey: pairsKey(layer), dateRange: range },
    orderBy: { fetchedAt: 'desc' },
    include: { pairs: { orderBy: { rank: 'asc' } } },
  });
  if (!snapshot) return null;

  return {
    meta: toMeta(snapshot),
    data: snapshot.pairs.map((row) => ({
      layer,
      originCode: row.originCode,
      originName: row.originName,
      targetCode: row.targetCode,
      targetName: row.targetName,
      value: row.value,
      rank: row.rank,
    })),
  };
}

export async function getLatestLocations(
  layer: Layer,
  role: LocationRole,
  range: DateRange,
): Promise<Dataset<LocationObservation> | null> {
  const snapshot = await prisma.datasetSnapshot.findFirst({
    where: { datasetKey: locationsKey(layer, role), dateRange: range },
    orderBy: { fetchedAt: 'desc' },
    include: { locations: { orderBy: { rank: 'asc' } } },
  });
  if (!snapshot) return null;

  return {
    meta: toMeta(snapshot),
    data: snapshot.locations.map((row) => ({
      layer,
      role,
      code: row.code,
      name: row.name,
      value: row.value,
      rank: row.rank,
    })),
  };
}

/** The last ingest run, and when each dataset was last stored. */
export async function getStatus() {
  const lastRun = await prisma.ingestionRun.findFirst({ orderBy: { id: 'desc' } });

  // Newest snapshot of each dataset + range.
  const datasets = await prisma.datasetSnapshot.findMany({
    distinct: ['datasetKey', 'dateRange'],
    orderBy: [{ datasetKey: 'asc' }, { dateRange: 'asc' }, { fetchedAt: 'desc' }],
    select: { datasetKey: true, dateRange: true, lastUpdated: true, fetchedAt: true },
  });

  return { lastRun, datasets };
}

function toMeta(snapshot: {
  dateStart: Date;
  dateEnd: Date;
  lastUpdated: Date;
  normalization: string;
  units: unknown;
  confidenceInfo: unknown;
  fetchedAt: Date;
}): SourceMeta {
  return {
    dateStart: snapshot.dateStart.toISOString(),
    dateEnd: snapshot.dateEnd.toISOString(),
    lastUpdated: snapshot.lastUpdated.toISOString(),
    normalization: snapshot.normalization,
    units: snapshot.units as SourceMeta['units'],
    confidenceInfo: snapshot.confidenceInfo as SourceMeta['confidenceInfo'],
    fetchedAt: snapshot.fetchedAt.toISOString(),
  };
}
