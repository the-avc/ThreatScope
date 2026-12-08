const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:4000';

/** URL of an endpoint on our own API (the browser never calls Cloudflare). */
export function apiUrl(path: string, params: Record<string, string | number> = {}): string {
  const query = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]));
  const qs = query.toString();
  return `${API_URL}${path}${qs ? `?${qs}` : ''}`;
}

/**
 * GETs JSON. Error messages use the API's `{ error }` body when there is one.
 * `cache: 'no-cache'` skips the browser's copy and asks the server (which answers a cheap
 * "304 Not Modified" when nothing changed).
 */
export async function getJson<T>(
  url: string,
  signal?: AbortSignal,
  cache: RequestCache = 'default',
): Promise<T> {
  const res = await fetch(url, { signal, cache });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error ?? `Request failed with HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}
