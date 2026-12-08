import { useCallback, useEffect, useRef, useState } from 'react';
import { getJson } from '../lib/api';

export type JsonState<T> =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'success'; data: T }
  | { status: 'error'; error: string };

type Result<T> = JsonState<T> & {
  /** Fetch again from scratch (shows the loading state). */
  reload: () => void;
  /** Fetch again quietly in the background, keeping the current data on screen. */
  refreshNow: () => void;
};

/**
 * Fetches JSON from `url` (null = don't fetch). Changing the URL aborts the previous request.
 * State is keyed by URL, so a stale response can never be shown for a newer request.
 *
 * With `refreshEveryMs`, the data is re-fetched quietly every so often while the tab is
 * visible, and right away when the visitor comes back to the tab.
 */
export function useJson<T>(url: string | null, refreshEveryMs?: number): Result<T> {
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

  // Quiet refresh: each call to refreshNow() bumps the counter, which runs one fetch.
  const [quietTick, setQuietTick] = useState(0);
  const handledTick = useRef(0);
  const refreshNow = useCallback(() => setQuietTick((n) => n + 1), []);

  useEffect(() => {
    if (!url || !key || quietTick === handledTick.current) return;
    handledTick.current = quietTick;
    const controller = new AbortController();
    // Ask the server, not the browser cache: we want to know whether there is newer data.
    getJson<T>(url, controller.signal, 'no-cache')
      .then((data) =>
        setResult((prev) =>
          // Only update when something changed, so the globe doesn't redraw for nothing.
          prev?.key === key && JSON.stringify(prev.data) === JSON.stringify(data)
            ? prev
            : { key, data },
        ),
      )
      .catch(() => {
        // Keep showing the data we have; the next refresh will try again.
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

  const reload = useCallback(() => setAttempt((n) => n + 1), []);

  if (!key) return { status: 'idle', reload, refreshNow };
  if (result?.key !== key) return { status: 'loading', reload, refreshNow };
  if (result.error !== undefined)
    return { status: 'error', error: result.error, reload, refreshNow };
  return { status: 'success', data: result.data as T, reload, refreshNow };
}
