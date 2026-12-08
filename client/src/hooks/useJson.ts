import { useCallback, useEffect, useState } from 'react';
import { getJson } from '../lib/api';

export type JsonState<T> =
  | { status: 'idle' }
  | { status: 'loading' }
  | { status: 'success'; data: T }
  | { status: 'error'; error: string };

/**
 * Fetches JSON from `url` (null = don't fetch). Changing the URL aborts the previous request.
 * State is keyed by URL, so a stale response can never be shown for a newer request.
 *
 * With `refreshEveryMs`, the data is re-fetched quietly in the background (no loading state)
 * while the tab is visible, and right away when the visitor comes back to the tab.
 */
export function useJson<T>(
  url: string | null,
  refreshEveryMs?: number,
): JsonState<T> & { reload: () => void } {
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

  // Quiet background refresh.
  useEffect(() => {
    if (!url || !key || !refreshEveryMs) return;
    const controller = new AbortController();

    const refresh = () => {
      if (document.hidden) return; // nobody is looking: don't ask the server
      getJson<T>(url, controller.signal)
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
    };

    const timer = setInterval(refresh, refreshEveryMs);
    document.addEventListener('visibilitychange', refresh);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', refresh);
      controller.abort();
    };
  }, [url, key, refreshEveryMs]);

  const reload = useCallback(() => setAttempt((n) => n + 1), []);

  if (!key) return { status: 'idle', reload };
  if (result?.key !== key) return { status: 'loading', reload };
  if (result.error !== undefined) return { status: 'error', error: result.error, reload };
  return { status: 'success', data: result.data as T, reload };
}
