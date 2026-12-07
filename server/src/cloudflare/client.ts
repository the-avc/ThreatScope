import { RADAR_BASE_URL } from './endpoints.js';

/** Error from a Radar call. Messages never contain the token. */
export class RadarError extends Error {
  constructor(
    message: string,
    readonly status?: number,
  ) {
    super(message);
    this.name = 'RadarError';
  }
}

export interface RadarClientOptions {
  token: string;
  timeoutMs?: number;
  maxRetries?: number;
  baseDelayMs?: number;
  maxDelayMs?: number;
  /** Injected in tests. */
  fetchImpl?: typeof fetch;
  sleep?: (ms: number) => Promise<void>;
}

export type RadarGet = (path: string, params: Record<string, string>) => Promise<unknown>;

const MAX_RETRY_AFTER_MS = 60_000;

const defaultSleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/**
 * Creates `radarGet()`, the only function that calls Cloudflare.
 * - adds the token (Authorization header only)
 * - times out each attempt after `timeoutMs`
 * - retries network errors, timeouts and 5xx with exponential backoff + full jitter
 * - on 429 waits for `Retry-After` (capped) before retrying
 * - fails immediately on any other 4xx
 */
export function createRadarClient(options: RadarClientOptions): RadarGet {
  const {
    token,
    timeoutMs = 10_000,
    maxRetries = 3,
    baseDelayMs = 500,
    maxDelayMs = 8_000,
    fetchImpl = fetch,
    sleep = defaultSleep,
  } = options;

  const backoff = (attempt: number) =>
    Math.round(Math.random() * Math.min(maxDelayMs, baseDelayMs * 2 ** attempt));

  return async function radarGet(path, params) {
    const url = `${RADAR_BASE_URL}${path}?${new URLSearchParams(params)}`;

    for (let attempt = 0; ; attempt++) {
      const canRetry = attempt < maxRetries;
      let res: Response;

      try {
        res = await fetchImpl(url, {
          headers: { Authorization: `Bearer ${token}`, Accept: 'application/json' },
          signal: AbortSignal.timeout(timeoutMs),
        });
      } catch (err) {
        // Network error or timeout.
        const reason = err instanceof Error ? `${err.name}: ${err.message}` : String(err);
        if (!canRetry) throw new RadarError(`Radar request failed for ${path} (${reason})`);
        await sleep(backoff(attempt));
        continue;
      }

      if (res.ok) {
        const body: unknown = await res.json();
        if (isFailureEnvelope(body)) {
          throw new RadarError(`Radar returned success=false for ${path}: ${describeErrors(body)}`);
        }
        return body;
      }

      if (res.status === 429 && canRetry) {
        await sleep(retryAfterMs(res.headers.get('retry-after')) ?? backoff(attempt));
        continue;
      }
      if (res.status >= 500 && canRetry) {
        await sleep(backoff(attempt));
        continue;
      }

      const detail = await res
        .json()
        .then((body: unknown) => (isFailureEnvelope(body) ? `: ${describeErrors(body)}` : ''))
        .catch(() => '');
      throw new RadarError(`Radar HTTP ${res.status} for ${path}${detail}`, res.status);
    }
  };
}

/** Parses `Retry-After` (seconds or HTTP date) into milliseconds, capped. */
export function retryAfterMs(header: string | null, now = Date.now()): number | undefined {
  if (!header) return undefined;
  const seconds = Number(header);
  const ms = Number.isFinite(seconds) ? seconds * 1000 : Date.parse(header) - now;
  if (!Number.isFinite(ms)) return undefined;
  return Math.min(Math.max(ms, 0), MAX_RETRY_AFTER_MS);
}

interface FailureEnvelope {
  success: false;
  errors?: { code?: number; message?: string }[];
}

function isFailureEnvelope(body: unknown): body is FailureEnvelope {
  return typeof body === 'object' && body !== null && (body as FailureEnvelope).success === false;
}

function describeErrors(body: FailureEnvelope): string {
  const errors = body.errors ?? [];
  if (errors.length === 0) return 'no error details';
  return errors.map((e) => `[${e.code ?? '?'}] ${e.message ?? ''}`.trim()).join('; ');
}
