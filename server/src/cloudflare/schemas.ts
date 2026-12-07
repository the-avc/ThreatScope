import { z } from 'zod';

/**
 * Zod schemas for the raw Radar responses, based on docs/data-dictionary.md.
 * Unknown extra fields are ignored; missing or malformed required fields fail the parse.
 */

/**
 * Usually ISO 3166-1 alpha-2, but Cloudflare geolocation also uses special codes such as
 * "T1" (Tor network) and "XX" (unknown). Seen in real L7 pairs beyond the top ~95 rows.
 */
const alpha2 = z.string().regex(/^[A-Z0-9]{2}$/, 'must be a 2-character location code');

/** Radar sends values as strings such as "4.32"; they must parse to a finite number. */
const numericString = z.string().trim().min(1).transform(Number).pipe(z.number());

const metaSchema = z.object({
  dateRange: z.array(z.object({ startTime: z.iso.datetime(), endTime: z.iso.datetime() })).min(1),
  lastUpdated: z.iso.datetime(),
  normalization: z.string(),
  units: z.array(z.object({ name: z.string(), value: z.string() })),
  confidenceInfo: z
    .object({ level: z.number().optional(), annotations: z.array(z.unknown()).optional() })
    .nullable()
    .optional()
    .transform((v) => v ?? null),
});

/** L3 pair rows have no `rank`; L7 pair rows do, but it isn't documented, so we ignore it. */
export const pairRowSchema = z.object({
  originCountryAlpha2: alpha2,
  originCountryName: z.string(),
  targetCountryAlpha2: alpha2,
  targetCountryName: z.string(),
  value: numericString,
});

const rank = z.number().int().positive();

export const originRowSchema = z.object({
  originCountryAlpha2: alpha2,
  originCountryName: z.string(),
  value: numericString,
  rank,
});

export const targetRowSchema = z.object({
  targetCountryAlpha2: alpha2,
  targetCountryName: z.string(),
  value: numericString,
  rank,
});

const envelope = <Row extends z.ZodType>(row: Row) =>
  z.object({
    success: z.literal(true),
    result: z.object({ top_0: z.array(row), meta: metaSchema }),
  });

export const pairsResponseSchema = envelope(pairRowSchema);
export const originsResponseSchema = envelope(originRowSchema);
export const targetsResponseSchema = envelope(targetRowSchema);

export type RadarMeta = z.infer<typeof metaSchema>;
