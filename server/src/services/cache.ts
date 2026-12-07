/**
 * Small in-memory cache for upstream datasets.
 *
 * - Fresh entry → returned as-is.
 * - Expired entry → returned immediately (stale-while-revalidate) and refreshed in the background.
 *   If the refresh fails, the old value stays, so a Cloudflare outage doesn't break the app.
 * - No entry → loaded; concurrent callers for the same key share ONE load (single-flight).
 *
 * The key space is small and fixed (datasets × date ranges), so there is no eviction.
 * In v0.5 this is replaced by Redis, shared between the API and the worker.
 */
export class DatasetCache {
  private readonly entries = new Map<string, { value: unknown; expiresAt: number }>();
  private readonly inflight = new Map<string, Promise<unknown>>();

  constructor(
    private readonly now: () => number = Date.now,
    private readonly onRefreshError: (key: string, err: unknown) => void = (key, err) =>
      console.warn(`[cache] background refresh failed for ${key}:`, errorMessage(err)),
  ) {}

  async get<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
    const entry = this.entries.get(key);

    if (entry && entry.expiresAt > this.now()) return entry.value as T;

    if (entry) {
      this.loadOnce(key, ttlMs, load).catch((err: unknown) => this.onRefreshError(key, err));
      return entry.value as T;
    }

    return this.loadOnce(key, ttlMs, load);
  }

  private loadOnce<T>(key: string, ttlMs: number, load: () => Promise<T>): Promise<T> {
    const pending = this.inflight.get(key);
    if (pending) return pending as Promise<T>;

    const promise = load()
      .then((value) => {
        this.entries.set(key, { value, expiresAt: this.now() + ttlMs });
        return value;
      })
      .finally(() => this.inflight.delete(key));

    this.inflight.set(key, promise);
    return promise;
  }
}

function errorMessage(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}
