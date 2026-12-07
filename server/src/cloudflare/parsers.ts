import { z } from 'zod';
import type {
  Dataset,
  Layer,
  LocationObservation,
  LocationRole,
  PairObservation,
  SourceMeta,
} from '../types/models.js';
import {
  originsResponseSchema,
  pairsResponseSchema,
  targetsResponseSchema,
  type RadarMeta,
} from './schemas.js';

/** Thrown when a Radar response doesn't match the expected shape. */
export class RadarSchemaError extends Error {
  constructor(what: string, error: z.ZodError) {
    const issues = error.issues
      .slice(0, 5)
      .map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`)
      .join('; ');
    super(`Unexpected Radar response for ${what}: ${issues}`);
    this.name = 'RadarSchemaError';
  }
}

function toSourceMeta(meta: RadarMeta, fetchedAt: string): SourceMeta {
  // The schema guarantees at least one dateRange entry.
  const window = meta.dateRange[0]!;
  return {
    dateStart: window.startTime,
    dateEnd: window.endTime,
    lastUpdated: meta.lastUpdated,
    normalization: meta.normalization,
    units: meta.units,
    confidenceInfo: meta.confidenceInfo,
    fetchedAt,
  };
}

export function parsePairs(
  raw: unknown,
  layer: Layer,
  fetchedAt: string,
): Dataset<PairObservation> {
  const parsed = pairsResponseSchema.safeParse(raw);
  if (!parsed.success) throw new RadarSchemaError(`${layer} pairs`, parsed.error);

  const { top_0, meta } = parsed.data.result;
  return {
    meta: toSourceMeta(meta, fetchedAt),
    data: top_0.map((row, index) => ({
      layer,
      originCode: row.originCountryAlpha2,
      originName: row.originCountryName,
      targetCode: row.targetCountryAlpha2,
      targetName: row.targetCountryName,
      value: row.value,
      rank: index + 1, // Radar lists pairs in rank order; L3 rows carry no rank field
    })),
  };
}

export function parseLocations(
  raw: unknown,
  layer: Layer,
  role: LocationRole,
  fetchedAt: string,
): Dataset<LocationObservation> {
  const what = `${layer} ${role} locations`;

  if (role === 'origin') {
    const parsed = originsResponseSchema.safeParse(raw);
    if (!parsed.success) throw new RadarSchemaError(what, parsed.error);
    const { top_0, meta } = parsed.data.result;
    return {
      meta: toSourceMeta(meta, fetchedAt),
      data: top_0.map((row) => ({
        layer,
        role,
        code: row.originCountryAlpha2,
        name: row.originCountryName,
        value: row.value,
        rank: row.rank,
      })),
    };
  }

  const parsed = targetsResponseSchema.safeParse(raw);
  if (!parsed.success) throw new RadarSchemaError(what, parsed.error);
  const { top_0, meta } = parsed.data.result;
  return {
    meta: toSourceMeta(meta, fetchedAt),
    data: top_0.map((row) => ({
      layer,
      role,
      code: row.targetCountryAlpha2,
      name: row.targetCountryName,
      value: row.value,
      rank: row.rank,
    })),
  };
}
