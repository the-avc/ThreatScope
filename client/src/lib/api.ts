const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:4000';

/** Small fetch wrapper: GETs JSON from our own API (never from Cloudflare). */
export async function apiGet<T>(path: string, signal?: AbortSignal): Promise<T> {
  const res = await fetch(`${API_URL}${path}`, { signal });
  if (!res.ok) {
    throw new Error(`Request to ${path} failed with HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}
