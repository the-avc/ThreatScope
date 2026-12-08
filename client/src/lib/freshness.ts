import type { SourceMeta } from '../types/api';

// Same freshness limits as the server (server/src/services/datasets.ts):
// 15 minutes for windows up to 14 days, 60 minutes for longer windows.

export function freshForMs(meta: SourceMeta): number {
  const days = (Date.parse(meta.dateEnd) - Date.parse(meta.dateStart)) / 86_400_000;
  return (days <= 14 ? 15 : 60) * 60_000;
}

/** Older than its limit: the server is probably fetching newer data right now. */
export function isStale(meta: SourceMeta, now = Date.now()): boolean {
  return now - Date.parse(meta.fetchedAt) > freshForMs(meta);
}

/** Older than twice its limit: refreshing has failed for a while (e.g. Cloudflare is down). */
export function isOutOfDate(meta: SourceMeta, now = Date.now()): boolean {
  return now - Date.parse(meta.fetchedAt) > 2 * freshForMs(meta);
}
