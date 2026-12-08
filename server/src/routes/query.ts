import type { Response } from 'express';
import { z } from 'zod';
import { DATE_RANGES, DEFAULT_DATE_RANGE, RADAR_MAX_LIMIT } from '../cloudflare/endpoints.js';

export const DEFAULT_LIMIT = 200;

/** Shared query fields. `limit` above Radar's maximum (200) is trimmed, not rejected. */
export const baseQuery = z.object({
  layer: z.enum(['L3', 'L7']),
  range: z.enum(DATE_RANGES).default(DEFAULT_DATE_RANGE),
  limit: z.coerce
    .number()
    .int()
    .positive()
    .default(DEFAULT_LIMIT)
    .transform((n) => Math.min(n, RADAR_MAX_LIMIT)),
});

export function sendInvalidQuery(res: Response, error: z.ZodError) {
  res.status(400).json({
    error: 'Invalid query',
    details: error.issues.map((i) => ({ field: i.path.join('.'), message: i.message })),
  });
}

/** Short browser cache; Express adds an ETag so unchanged data comes back as 304. */
export function setCacheHeaders(res: Response) {
  res.setHeader('Cache-Control', 'public, max-age=60');
}
