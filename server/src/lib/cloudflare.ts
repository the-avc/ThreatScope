import { z } from "zod";
import type {
  DateRange,
  Layer,
  LocationsData,
  PairsData,
  Role,
  SourceMeta,
} from "../types.js";

// ============================================================================================
// Everything that talks to Cloudflare Radar lives in this file:
//   1. WHICH data we ask for   (DATE_RANGES, DATASETS)
//   2. HOW we ask for it       (radarGet: one HTTP call, with retries)
//   3. CHECKING the answer     (parsePairs / parseLocations: reject anything that looks wrong)
// It does not touch the database. lib/ingest.ts calls these functions and saves the result.
// ============================================================================================

const RADAR_URL = "https://api.cloudflare.com/client/v4";

// ---------- 1. Which data we ask for ----------

// The date windows a visitor can pick. A fixed list keeps the number of datasets small (6 × 6 = 36).
export const DATE_RANGES: DateRange[] = [
  "1d",
  "7d",
  "14d",
  "30d",
  "60d",
  "90d",
];

// Radar returns at most 200 rows per request. We always fetch 200 and cut the list down
// when answering a visitor who asked for fewer (see controllers/attack-controllers.ts).
export const MAX_LIMIT = 200;

// The names of our six datasets. In TypeScript, a type like this means
// "a string, but only one of these six values", so a typo such as 'l7Pair' is caught while coding.
export type DatasetKey =
  | "l3Pairs"
  | "l3Origins"
  | "l3Targets"
  | "l7Pairs"
  | "l7Origins"
  | "l7Targets";

// The same six names as a list we can loop over (lib/ingest.ts builds its 36 jobs from it)
export const DATASET_KEYS: DatasetKey[] = [
  "l3Pairs",
  "l3Origins",
  "l3Targets",
  "l7Pairs",
  "l7Origins",
  "l7Targets",
];

// What we need to know about each dataset
interface DatasetInfo {
  path: string; // the Radar endpoint
  layer: Layer; // 'L3' (network attacks) or 'L7' (web/HTTP attacks)
  role?: Role; // 'origin' or 'target' for country lists; missing for pairs (origin → target)
}

// The six Radar endpoints we use.
// `Record<DatasetKey, DatasetInfo>` means: an object whose keys are exactly the six dataset
// names, and every value is a DatasetInfo. So DATASETS.l7Pairs.path is always there.
export const DATASETS: Record<DatasetKey, DatasetInfo> = {
  l3Pairs: { path: "/radar/attacks/layer3/top/attacks", layer: "L3" },
  l3Origins: {
    path: "/radar/attacks/layer3/top/locations/origin",
    layer: "L3",
    role: "origin",
  },
  l3Targets: {
    path: "/radar/attacks/layer3/top/locations/target",
    layer: "L3",
    role: "target",
  },
  l7Pairs: { path: "/radar/attacks/layer7/top/attacks", layer: "L7" },
  l7Origins: {
    path: "/radar/attacks/layer7/top/locations/origin",
    layer: "L7",
    role: "origin",
  },
  l7Targets: {
    path: "/radar/attacks/layer7/top/locations/target",
    layer: "L7",
    role: "target",
  },
};

// Turn what the visitor asked for into a dataset name:
//   datasetKey('L7')           → 'l7Pairs'
//   datasetKey('L3', 'origin') → 'l3Origins'
export function datasetKey(layer: Layer, role?: Role): DatasetKey {
  if (layer === "L3") {
    if (role === "origin") return "l3Origins";
    if (role === "target") return "l3Targets";
    return "l3Pairs";
  }
  if (role === "origin") return "l7Origins";
  if (role === "target") return "l7Targets";
  return "l7Pairs";
}

// ---------- 2. How we ask for it ----------

const TIMEOUT_MS = 10_000; // give up on one request after 10 seconds
const MAX_ATTEMPTS = 4; // the first try + 3 retries
const MAX_RETRY_AFTER_MS = 60_000; // never wait longer than 1 minute when Cloudflare says "slow down"

// Wait for `ms` milliseconds. Use it as: await sleep(1000)
export function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

// How long to wait before retry number `attempt` (1, 2, 3, ...).
// The limit doubles each time (0.5 s, 1 s, 2 s, 4 s, at most 8 s), and we pick a random time
// below it. The randomness ("jitter") stops many failed requests from all retrying at once.
function backoffMs(attempt: number) {
  const limit = Math.min(8000, 500 * 2 ** (attempt - 1));
  return Math.round(Math.random() * limit);
}

// On "429 Too Many Requests", Cloudflare may send a Retry-After header with the number of
// seconds to wait. Returns that time in ms (at most 1 minute), or null if there is no usable header.
function retryAfterMs(res: Response) {
  const seconds = Number(res.headers.get("retry-after")); // missing header → 0, text → NaN
  if (!seconds || seconds < 0) return null; // 0 and NaN both count as "no usable value"
  return Math.min(seconds * 1000, MAX_RETRY_AFTER_MS);
}

// The parts of Cloudflare's JSON reply that we look at here.
// (`?` means the field may be missing.) The full reply is checked later by Zod.
interface RadarReply {
  success?: boolean;
  errors?: { code?: number; message?: string }[];
}

// Cloudflare's error list as one readable line, e.g. "[2001] Bad dateRange"
function radarErrors(reply: RadarReply) {
  const errors = reply.errors ?? [];
  if (errors.length === 0) return "no error details";
  return errors
    .map((e) => `[${e.code ?? "?"}] ${e.message ?? ""}`.trim())
    .join("; ");
}

// GET one Radar endpoint for one date range and return the JSON reply (not yet checked).
//
// What happens on problems:
//   - network error or timeout → wait a little, try again
//   - 5xx (Cloudflare's own error) → wait a little, try again
//   - 429 (too many requests)  → wait as long as Cloudflare asks, try again
//   - any other 4xx (e.g. bad token) → stop now, retrying won't fix it
// After MAX_ATTEMPTS tries we give up and throw an Error.
//
// The token goes only in the Authorization header. It never appears in the URL or in errors.
export async function radarGet(
  path: string,
  range: DateRange,
): Promise<unknown> {
  const url = `${RADAR_URL}${path}?format=json&dateRange=${range}&limit=${MAX_LIMIT}`;
  const headers = {
    Authorization: `Bearer ${process.env.CLOUDFLARE_API_TOKEN}`,
    Accept: "application/json",
  };

  for (let attempt = 1; attempt <= MAX_ATTEMPTS; attempt++) {
    const isLastAttempt = attempt === MAX_ATTEMPTS;

    // Send the request. fetch() throws on network errors; AbortSignal.timeout makes it
    // throw a TimeoutError too if Cloudflare hasn't answered within TIMEOUT_MS.
    let res: Response;
    try {
      res = await fetch(url, {
        headers,
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch (error) {
      if (isLastAttempt) {
        // { cause: error } keeps the original error attached, which helps when debugging
        throw new Error(
          `Cloudflare request failed for ${path} (${String(error)})`,
          {
            cause: error,
          },
        );
      }
      await sleep(backoffMs(attempt));
      continue; // go round the loop again
    }

    // 2xx: success. Cloudflare can still say success=false inside the JSON.
    if (res.ok) {
      const reply = (await res.json()) as RadarReply; // "as" = we tell TypeScript the shape we expect
      if (reply?.success === false) {
        throw new Error(
          `Cloudflare returned success=false for ${path}: ${radarErrors(reply)}`,
        );
      }
      return reply;
    }

    // 429: we are asking too often. Wait the time Cloudflare asks for (or our own back-off).
    if (res.status === 429 && !isLastAttempt) {
      await sleep(retryAfterMs(res) ?? backoffMs(attempt));
      continue;
    }

    // 5xx: a problem on Cloudflare's side that may go away. Wait, then try again.
    if (res.status >= 500 && !isLastAttempt) {
      await sleep(backoffMs(attempt));
      continue;
    }

    // Anything else (or the last attempt failed): stop, with Cloudflare's error details if any.
    // .catch(() => null) means "if the body isn't JSON, use null instead of crashing".
    const reply = (await res.json().catch(() => null)) as RadarReply | null;
    const details = reply?.success === false ? `: ${radarErrors(reply)}` : "";
    throw new Error(`Cloudflare HTTP ${res.status} for ${path}${details}`);
  }
}

// ---------- 3. Checking Cloudflare's answers ----------
// Zod "schemas" describe the shape we expect. schema.safeParse(reply) compares the reply with
// that shape and gives back either { success: true, data } or { success: false, error }.
// We never invent data: if a required field is missing or a value isn't a number, the whole
// reply is rejected. Extra fields are ignored. (Field list: docs/data-dictionary.md)

// Usually a 2-letter country code (US, IN), but Cloudflare also uses "T1" (Tor) and "XX" (unknown)
const locationCode = z
  .string()
  .regex(/^[A-Z0-9]{2}$/, "must be a 2-character location code");

// Radar sends values as text, e.g. "4.32". Read this chain left to right:
//   must be text → trim spaces → must not be empty → convert with Number() → result must be a real number
// So "4.32" becomes 4.32, while "abc" (→ NaN) or "" is rejected.
const numberText = z.string().trim().min(1).transform(Number).pipe(z.number());

// A whole number of 1 or more
const rank = z.number().int().positive();

// The "meta" part that every Radar reply has
const metaSchema = z.object({
  dateRange: z
    .array(z.object({ startTime: z.iso.datetime(), endTime: z.iso.datetime() }))
    .min(1),
  lastUpdated: z.iso.datetime(),
  normalization: z.string(), // e.g. "PERCENTAGE"
  units: z.array(z.object({ name: z.string(), value: z.string() })), // e.g. [{ name: "*", value: "bytes" }]
  // .nullish() = the field may be null or missing. It has been null in every reply so far.
  confidenceInfo: z
    .object({
      level: z.number().optional(),
      annotations: z.array(z.unknown()).optional(),
    })
    .nullish(),
});

// z.infer turns a schema into the matching TypeScript type, so we don't write the shape twice
type RadarMeta = z.infer<typeof metaSchema>;

// Pairs reply: rows of "origin country → target country". These rows have no usable rank
// (L3 has none at all), so we number them ourselves from the order of the list.
const pairsReply = z.object({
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

// Origins reply: the countries attacks come FROM
const originsReply = z.object({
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

// Targets reply: the countries attacks go TO
const targetsReply = z.object({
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

// Turn Zod's list of problems into one Error, e.g.
// "Unexpected Radar response for L7 pairs: result.top_0.3.value: Invalid input"
function badReply(what: string, error: z.ZodError) {
  const problems = error.issues
    .slice(0, 5) // the first 5 problems are enough to see what's wrong
    .map((issue) => `${issue.path.join(".") || "(root)"}: ${issue.message}`)
    .join("; ");
  return new Error(`Unexpected Radar response for ${what}: ${problems}`);
}

// Radar's meta → our own SourceMeta (types.ts). fetchedAt = when WE got the data.
function toMeta(meta: RadarMeta, fetchedAt: string): SourceMeta {
  // The schema already checked that there is at least one window.
  // The "!" tells TypeScript "this is not undefined, trust me".
  const window = meta.dateRange[0]!;
  return {
    dateStart: window.startTime,
    dateEnd: window.endTime,
    lastUpdated: meta.lastUpdated,
    normalization: meta.normalization,
    units: meta.units,
    confidenceInfo: meta.confidenceInfo ?? null, // missing → null
    fetchedAt,
  };
}

// Check a pairs reply and turn it into our PairsData shape. Throws if the reply looks wrong.
export function parsePairs(
  reply: unknown,
  layer: Layer,
  fetchedAt: string,
): PairsData {
  const parsed = pairsReply.safeParse(reply);
  if (!parsed.success) throw badReply(`${layer} pairs`, parsed.error);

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
      rank: index + 1, // the list is already biggest-first
    })),
  };
}

// Check an origins or targets reply and turn it into our LocationsData shape.
// The two replies differ only in their field names (originCountry... vs targetCountry...).
export function parseLocations(
  reply: unknown,
  layer: Layer,
  role: Role,
  fetchedAt: string,
): LocationsData {
  const what = `${layer} ${role} locations`;

  if (role === "origin") {
    const parsed = originsReply.safeParse(reply);
    if (!parsed.success) throw badReply(what, parsed.error);

    const { meta, top_0 } = parsed.data.result;
    return {
      meta: toMeta(meta, fetchedAt),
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

  const parsed = targetsReply.safeParse(reply);
  if (!parsed.success) throw badReply(what, parsed.error);

  const { meta, top_0 } = parsed.data.result;
  return {
    meta: toMeta(meta, fetchedAt),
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
