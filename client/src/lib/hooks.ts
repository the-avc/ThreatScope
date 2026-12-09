import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import type { DateRange, Layer, LocationsResponse, PairsResponse, SourceMeta } from '../types';
import type { Theme } from './theme';
import { isStale } from './utils';

const API_URL = import.meta.env.VITE_API_URL ?? 'http://localhost:4000';

// URL of an endpoint on our own API (the browser never calls Cloudflare)
function apiUrl(path: string, params: Record<string, string | number>): string {
  const query = new URLSearchParams(Object.entries(params).map(([k, v]) => [k, String(v)]));
  return `${API_URL}${path}?${query}`;
}

// GET JSON. Errors use the API's { error } message when there is one.
// cache 'no-cache' asks the server instead of the browser's copy (a cheap 304 if unchanged).
async function getJson<T>(url: string, signal?: AbortSignal, cache: RequestCache = 'default') {
  const res = await fetch(url, { signal, cache });
  if (!res.ok) {
    const body = (await res.json().catch(() => null)) as { error?: string } | null;
    throw new Error(body?.error ?? `Request failed with HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

// ---------- useJson ----------

export type JsonState<T> =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'success'; data: T }
  | { status: 'error'; error: string };

// Fetches JSON from `url` (null = don't fetch). Changing the URL cancels the old request, and
// state is keyed by URL so an old response is never shown for a newer request.
// With refreshEveryMs, it re-fetches quietly while the tab is visible and when the visitor
// comes back to the tab.
export function useJson<T>(url: string | null, refreshEveryMs?: number) {
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{ key: string; data?: T; error?: string } | null>(null);
  const key = url ? `${attempt}:${url}` : null;

  useEffect(() => {
    if (!url || !key) return;
    const controller = new AbortController();
    getJson<T>(url, controller.signal)
      .then((data) => setResult({ key, data }))
      .catch((err: unknown) => {
        if (controller.signal.aborted) return;
        setResult({ key, error: err instanceof Error ? err.message : String(err) });
      });
    return () => controller.abort();
  }, [url, key]);

  // Quiet refresh: each refreshNow() bumps the counter, which runs one background fetch
  const [quietTick, setQuietTick] = useState(0);
  const handledTick = useRef(0);
  const refreshNow = useCallback(() => setQuietTick((n) => n + 1), []);

  useEffect(() => {
    if (!url || !key || quietTick === handledTick.current) return;
    handledTick.current = quietTick;
    const controller = new AbortController();
    getJson<T>(url, controller.signal, 'no-cache')
      .then((data) =>
        setResult((prev) =>
          // Only update when something changed, so the globe doesn't redraw for nothing
          prev?.key === key && JSON.stringify(prev.data) === JSON.stringify(data)
            ? prev
            : { key, data },
        ),
      )
      .catch(() => {
        // Keep showing the data we have; the next refresh tries again
      });
    return () => controller.abort();
  }, [url, key, quietTick]);

  useEffect(() => {
    if (!url || !refreshEveryMs) return;
    const tick = () => {
      if (!document.hidden) refreshNow(); // nobody is looking: don't ask the server
    };
    const timer = setInterval(tick, refreshEveryMs);
    document.addEventListener('visibilitychange', tick);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', tick);
    };
  }, [url, refreshEveryMs, refreshNow]);

  // reload: fetch again showing the loading state. refreshNow: fetch quietly in the background.
  const reload = useCallback(() => setAttempt((n) => n + 1), []);

  let state: JsonState<T>;
  if (!key) state = { status: 'idle' };
  else if (result?.key !== key) state = { status: 'loading' };
  else if (result.error !== undefined) state = { status: 'error', error: result.error };
  else state = { status: 'success', data: result.data as T };
  return { ...state, reload, refreshNow };
}

// ---------- Attack data ----------

const REFRESH_EVERY_MS = 2 * 60_000;
// When the server answers with old data it is fetching newer data from Cloudflare right now
// (up to a minute for heavy queries), so ask again after these delays.
const STALE_RETRY_DELAYS_MS = [5_000, 10_000, 20_000, 40_000];

export function usePairs(layer: Layer, range: DateRange) {
  const state = useJson<PairsResponse>(
    apiUrl('/api/pairs', { layer, range, limit: 200 }),
    REFRESH_EVERY_MS,
  );
  const meta = state.status === 'success' ? state.data.meta : null;
  const { refreshNow } = state;

  // round restarts the re-asking (the Refresh button); gaveUp marks the data we stopped on
  const [round, setRound] = useState(0);
  const [gaveUp, setGaveUp] = useState<{ meta: SourceMeta; round: number } | null>(null);

  useEffect(() => {
    if (!meta || !isStale(meta)) return;
    let step = 0;
    let timer: ReturnType<typeof setTimeout>;
    const next = () => {
      const delay = STALE_RETRY_DELAYS_MS[step++];
      if (delay === undefined) {
        setGaveUp({ meta, round });
        return;
      }
      timer = setTimeout(() => {
        refreshNow();
        next();
      }, delay);
    };
    next();
    return () => clearTimeout(timer); // newer data arrived, or the layer/range changed
  }, [meta, round, refreshNow]);

  // Still waiting for newer data (only matters when the data is old)
  const checking = meta !== null && !(gaveUp?.meta === meta && gaveUp.round === round);

  const retry = useCallback(() => {
    refreshNow();
    setRound((r) => r + 1);
  }, [refreshNow]);

  return { ...state, checking, retry };
}

// Origin and target rankings; only fetched while a country is open
export function useLocations(layer: Layer, range: DateRange, enabled: boolean) {
  const params = { layer, range, limit: 200 };
  const origins = useJson<LocationsResponse>(
    enabled ? apiUrl('/api/locations', { ...params, role: 'origin' }) : null,
  );
  const targets = useJson<LocationsResponse>(
    enabled ? apiUrl('/api/locations', { ...params, role: 'target' }) : null,
  );
  return { origins, targets };
}

// ---------- Settings remembered in this browser ----------

// localStorage can be blocked (private mode); then we just don't remember
function readStored(key: string): string | null {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function writeStored(key: string, value: string) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // not critical
  }
}

// Dark / light: the saved choice, else the system setting
export function useTheme() {
  const [theme, setTheme] = useState<Theme>(() => {
    const saved = readStored('threatscope:theme');
    if (saved === 'dark' || saved === 'light') return saved;
    return window.matchMedia('(prefers-color-scheme: light)').matches ? 'light' : 'dark';
  });

  useEffect(() => {
    document.documentElement.classList.toggle('dark', theme === 'dark');
    document.documentElement.style.colorScheme = theme;
    writeStored('threatscope:theme', theme);
  }, [theme]);

  return [theme, setTheme] as const;
}

export function useStoredFlag(key: string, defaultValue: boolean) {
  const [value, setValue] = useState(() => {
    const saved = readStored(key);
    return saved === 'true' || saved === 'false' ? saved === 'true' : defaultValue;
  });
  useEffect(() => writeStored(key, String(value)), [key, value]);
  return [value, setValue] as const;
}

export function useStoredNumber(key: string, defaultValue: number, min: number, max: number) {
  const [value, setValue] = useState(() => {
    const saved = readStored(key);
    const n = Number(saved);
    return saved !== null && n >= min && n <= max ? n : defaultValue;
  });
  useEffect(() => writeStored(key, String(value)), [key, value]);
  return [value, setValue] as const;
}

// True when the user asked the OS for reduced motion
export function usePrefersReducedMotion(): boolean {
  const query = '(prefers-reduced-motion: reduce)';
  return useSyncExternalStore(
    (onChange) => {
      const mql = window.matchMedia(query);
      mql.addEventListener('change', onChange);
      return () => mql.removeEventListener('change', onChange);
    },
    () => window.matchMedia(query).matches,
  );
}
