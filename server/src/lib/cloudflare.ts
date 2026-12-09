import { z } from 'zod';
import type {
  DateRange,
  Layer,
  LocationObservation,
  LocationsData,
  PairsData,
  Role,
  SourceMeta,
} from '../types.js';

// Everything that talks to Cloudflare Radar lives in this file.

const RADAR_URL = 'https://api.cloudflare.com/client/v4';

// Date windows users can pick (a fixed list keeps the number of datasets small)
export const DATE_RANGES: DateRange[] = ['1d', '7d', '14d', '30d', '60d', '90d'];

// Radar's maximum. We always fetch this many and cut the list down when answering.
export const MAX_LIMIT = 200;

export type DatasetKey =
  'l3Pairs' | 'l3Origins' | 'l3Targets' | 'l7Pairs' | 'l7Origins' | 'l7Targets';

// The six Radar endpoints we use
export const DATASETS: Record<DatasetKey, { path: string; layer: Layer; role?: Role }> = {
  l3Pairs: { path: '/radar/attacks/layer3/top/attacks', layer: 'L3' },
  l3Origins: { path: '/radar/attacks/layer3/top/locations/origin', layer: 'L3', role: 'origin' },
  l3Targets: { path: '/radar/attacks/layer3/top/locations/target', layer: 'L3', role: 'target' },
  l7Pairs: { path: '/radar/attacks/layer7/top/attacks', layer: 'L7' },
  l7Origins: { path: '/radar/attacks/layer7/top/locations/origin', layer: 'L7', role: 'origin' },
  l7Targets: { path: '/radar/attacks/layer7/top/locations/target', layer: 'L7', role: 'target' },
};

// "l7Pairs" for (L7), "l3Origins" for (L3, origin), ...
export function datasetKey(layer: Layer, role?: Role): DatasetKey {
  const kind = role === 'origin' ? 'Origins' : role === 'target' ? 'Targets' : 'Pairs';
  return `${layer.toLowerCase()}${kind}` as DatasetKey;
}

// ---------- Calling Cloudflare ----------

const TIMEOUT_MS = 10_000;
const MAX_RETRIES = 3;
const MAX_RETRY_AFTER_MS = 60_000;

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

// Random wait that grows each attempt (up to 0.5 s, 1 s, 2 s, ... at most 8 s)
const backoffMs = (attempt: number) =>
  Math.round(Math.random() * Math.min(8000, 500 * 2 ** attempt));

// GET one Radar endpoint. The token goes only in the Authorization header, never in messages.
// Network errors, timeouts and 5xx are retried; 429 waits for Retry-After; other 4xx fail at once.
export async function radarGet(path: string, range: DateRange, limit = MAX_LIMIT) {
  const query = new URLSearchParams({ format: 'json', dateRange: range, limit: String(limit) });
  const url = `${RADAR_URL}${path}?${query}`;

  for (let attempt = 0; ; attempt++) {
    const canRetry = attempt < MAX_RETRIES;
    let res: Response;

    try {
      res = await fetch(url, {
        headers: {
          Authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}`,
          Accept: 'application/json',
        },
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      // network error or timeout
      const reason = error instanceof Error ? `${error.name}: ${error.message}` : String(error);
      if (!canRetry) {
        throw new Error(`Cloudflare request failed for ${path} (${reason})`, { cause: error });
      }
      await sleep(backoffMs(attempt));
      continue;
    }

    if (res.ok) {
      const body: unknown = await res.json();
      if (isFailure(body)) {
        throw new Error(`Cloudflare returned success=false for ${path}: ${errorDetails(body)}`);
      }
      return body;
    }

    if (res.status === 429 && canRetry) {
      await sleep(retryAfterMs(res.headers.get('retry-after')) ?? backoffMs(attempt));
      continue;
    }
    if (res.status >= 500 && canRetry) {
      await sleep(backoffMs(attempt));
      continue;
    }

    const body: unknown = await res.json().catch(() => null);
    const details = isFailure(body) ? `: ${errorDetails(body)}` : '';
    throw new Error(`Cloudflare HTTP ${res.status} for ${path}${details}`);
  }
}

// Retry-After is either seconds or a date. Capped at one minute.
function retryAfterMs(header: string | null) {
  if (!header) return undefined;
  const seconds = Number(header);
  const ms = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(header) - Date.now();
  if (!Number.isFinite(ms)) return undefined;
  return Math.min(Math.max(ms, 0), MAX_RETRY_AFTER_MS);
}

interface Failure {
  success: false;
  errors?: { code?: number; message?: string }[];
}

function isFailure(body: unknown): body is Failure {
  return typeof body === 'object' && body !== null && (body as Failure).success === false;
}

function errorDetails(body: Failure) {
  const errors = body.errors ?? [];
  if (errors.length === 0) return 'no error details';
  return errors.map((e) => `[${e.code ?? '?'}] ${e.message ?? ''}`.trim()).join('; ');
}

// ---------- Checking Cloudflare's answers ----------
// We never invent data: if a required field is missing or a value isn't a number, the whole
// response is rejected. Extra fields are ignored. (Field list: docs/data-dictionary.md)

// Usually a 2-letter country code, but Cloudflare also uses "T1" (Tor) and "XX" (unknown)
const locationCode = z.string().regex(/^[A-Z0-9]{2}$/, 'must be a 2-character location code');

// Radar sends values as text such as "4.32"; they must turn into real numbers
const numberText = z.string().trim().min(1).transform(Number).pipe(z.number());

const rank = z.number().int().positive();

const metaSchema = z.object({
  dateRange: z.array(z.object({ startTime: z.iso.datetime(), endTime: z.iso.datetime() })).min(1),
  lastUpdated: z.iso.datetime(),
  normalization: z.string(),
  units: z.array(z.object({ name: z.string(), value: z.string() })),
  confidenceInfo: z
    .object({ level: z.number().optional(), annotations: z.array(z.unknown()).optional() })
    .nullish()
    .transform((v) => v ?? null),
});

// Pair rows have no usable rank (L3 has none), so rank comes from the order of the list
const pairsResponse = z.object({
  success: z.literal(true),
  result: z.object({
    meta: metaSchema,
    top_0: z.array(
      z.object({
        originCountryAlpha2: locationCode,
        originCountryName: z.string(),
        targetCountryAlpha2: locationCode,
        targetCountryName: z.string(),
        value: numberText,
      }),
    ),
  }),
});

const originsResponse = z.object({
  success: z.literal(true),
  result: z.object({
    meta: metaSchema,
    top_0: z.array(
      z.object({
        originCountryAlpha2: locationCode,
        originCountryName: z.string(),
        value: numberText,
        rank,
      }),
    ),
  }),
});

const targetsResponse = z.object({
  success: z.literal(true),
  result: z.object({
    meta: metaSchema,
    top_0: z.array(
      z.object({
        targetCountryAlpha2: locationCode,
        targetCountryName: z.string(),
        value: numberText,
        rank,
      }),
    ),
  }),
});

function badResponse(what: string, error: z.ZodError) {
  const problems = error.issues
    .slice(0, 5)
    .map((i) => `${i.path.join('.') || '(root)'}: ${i.message}`)
    .join('; ');
  return new Error(`Unexpected Radar response for ${what}: ${problems}`);
}

function toMeta(meta: z.infer<typeof metaSchema>, fetchedAt: string): SourceMeta {
  const window = meta.dateRange[0]!; // the schema makes sure there is one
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

export function parsePairs(raw: unknown, layer: Layer, fetchedAt: string): PairsData {
  const parsed = pairsResponse.safeParse(raw);
  if (!parsed.success) throw badResponse(`${layer} pairs`, parsed.error);

  const { meta, top_0 } = parsed.data.result;
  return {
    meta: toMeta(meta, fetchedAt),
    data: top_0.map((row, index) => ({
      layer,
      originCode: row.originCountryAlpha2,
      originName: row.originCountryName,
      targetCode: row.targetCountryAlpha2,
      targetName: row.targetCountryName,
      value: row.value,
      rank: index + 1,
    })),
  };
}

export function parseLocations(
  raw: unknown,
  layer: Layer,
  role: Role,
  fetchedAt: string,
): LocationsData {
  const what = `${layer} ${role} locations`;

  if (role === 'origin') {
    const parsed = originsResponse.safeParse(raw);
    if (!parsed.success) throw badResponse(what, parsed.error);
    const { meta, top_0 } = parsed.data.result;
    const data: LocationObservation[] = top_0.map((row) => ({
      layer,
      role,
      code: row.originCountryAlpha2,
      name: row.originCountryName,
      value: row.value,
      rank: row.rank,
    }));
    return { meta: toMeta(meta, fetchedAt), data };
  }

  const parsed = targetsResponse.safeParse(raw);
  if (!parsed.success) throw badResponse(what, parsed.error);
  const { meta, top_0 } = parsed.data.result;
  const data: LocationObservation[] = top_0.map((row) => ({
    layer,
    role,
    code: row.targetCountryAlpha2,
    name: row.targetCountryName,
    value: row.value,
    rank: row.rank,
  }));
  return { meta: toMeta(meta, fetchedAt), data };
}
