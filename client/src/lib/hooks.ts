import { useCallback, useEffect, useState } from "react";
import type {
  DateRange,
  Layer,
  LocationsResponse,
  PairsResponse,
  SourceMeta,
} from "../types";
import type { Theme } from "./theme";
import { isStale } from "./utils";

// Our own React hooks: fetching data from the API, and settings remembered in the browser.

// The API's address. On Vercel it comes from the VITE_API_URL setting; locally it's port 4000.
const API_URL = import.meta.env.VITE_API_URL ?? "http://localhost:4000";

// GET a URL and return its JSON. Throws an Error with the API's message if the request fails.
// cache: 'no-cache' makes the browser ask the server instead of reusing its saved copy (the
// server then answers a cheap "304 Not Modified" if nothing changed).
// <T> is "the type of the JSON we expect": the caller fills it in, e.g. getJson<PairsResponse>(...).
async function getJson<T>(
  url: string,
  cache: RequestCache = "default",
  signal?: AbortSignal,
) {
  const res = await fetch(url, { cache, signal });
  if (!res.ok) {
    // Our API answers errors as { error: "message" }. If the body isn't JSON, use null.
    const body = await res.json().catch(() => null);
    throw new Error(body?.error ?? `Request failed with HTTP ${res.status}`);
  }
  return (await res.json()) as T;
}

// ---------- useJson: fetch JSON and keep it in state ----------

// What a finished request gave us, and which URL it was for
interface Result<T> {
  url: string;
  data: T | null;
  error: string | null;
}

// Fetch JSON from `url`. Pass null as the url to fetch nothing.
// Returns:
//   data       the JSON, or null while loading / after an error
//   error      an error message, or null
//   loading    true until the first answer for this URL arrives
//   reload()   fetch again, showing "Loading…" (the "Try again" button)
//   refreshNow() fetch again quietly in the background; the screen only changes if the data did
// With refreshEveryMs it also refreshes quietly on a timer, and when the visitor comes back to
// the tab, but never while the tab is hidden (nobody is looking, so don't bother the server).
export function useJson<T>(url: string | null, refreshEveryMs?: number) {
  const [result, setResult] = useState<Result<T> | null>(null);
  const [reloadCount, setReloadCount] = useState(0);

  // Fetch whenever the URL changes (or reload() is called)
  useEffect(() => {
    if (!url) return;
    // If the URL changes before the answer arrives, the cleanup below cancels this request,
    // so an old answer can never replace a newer one.
    const controller = new AbortController();
    getJson<T>(url, "default", controller.signal)
      .then((data) => setResult({ url, data, error: null }))
      .catch((error) => {
        if (controller.signal.aborted) return; // cancelled on purpose: not a real error
        setResult({ url, data: null, error: error.message });
      });
    return () => controller.abort();
  }, [url, reloadCount]);

  // useCallback keeps the same function between renders (it only changes when `url` does),
  // so the effect below doesn't restart its timer on every render.
  const refreshNow = useCallback(() => {
    if (!url) return;
    getJson<T>(url, "no-cache")
      .then((data) =>
        setResult((previous) => {
          // The visitor has moved on to other data (or the first answer hasn't arrived): ignore
          if (!previous || previous.url !== url) return previous;
          // Same data as before: keep the old object, so React (and the globe) don't redraw
          if (JSON.stringify(previous.data) === JSON.stringify(data))
            return previous;
          return { url, data, error: null };
        }),
      )
      .catch(() => {
        // Keep showing what we have; the next refresh tries again
      });
  }, [url]);

  // Quiet refresh every refreshEveryMs, and when the tab becomes visible again
  useEffect(() => {
    if (!url || !refreshEveryMs) return;
    const refreshIfVisible = () => {
      if (!document.hidden) refreshNow();
    };
    const timer = setInterval(refreshIfVisible, refreshEveryMs);
    document.addEventListener("visibilitychange", refreshIfVisible);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshIfVisible);
    };
  }, [url, refreshEveryMs, refreshNow]);

  function reload() {
    setResult(null); // back to "Loading…"
    setReloadCount((count) => count + 1); // changing this re-runs the fetch effect above
  }

  // Only use the result if it belongs to the URL we want now
  const current = result && result.url === url ? result : null;
  return {
    data: current ? current.data : null,
    error: current ? current.error : null,
    loading: url !== null && current === null,
    reload,
    refreshNow,
  };
}

// ---------- Attack data ----------

// The API's address for one endpoint, e.g. apiUrl('/api/pairs', { layer: 'L7' })
function apiUrl(path: string, params: Record<string, string>) {
  return `${API_URL}${path}?${new URLSearchParams(params)}`;
}

const REFRESH_EVERY_MS = 2 * 60_000; // quiet refresh every 2 minutes

// When the server answers with old data, it is fetching newer data from Cloudflare right now
// (that can take up to a minute), so we ask again after 5, 15, 35 and 75 seconds.
const ASK_AGAIN_AFTER_MS = [5_000, 15_000, 35_000, 75_000];

// The top 200 attack pairs for a layer and date range (the arcs on the globe).
// Also returns:
//   checking  true while we're still asking again for newer data (shows "updating…")
//   retry()   the "Refresh" button: ask again from the start
export function usePairs(layer: Layer, range: DateRange) {
  const pairs = useJson<PairsResponse>(
    apiUrl("/api/pairs", { layer, range, limit: "200" }),
    REFRESH_EVERY_MS,
  );
  const meta = pairs.data ? pairs.data.meta : null;
  const { refreshNow } = pairs;

  const [gaveUpOn, setGaveUpOn] = useState<SourceMeta | null>(null); // the old data we stopped asking about
  const [retryCount, setRetryCount] = useState(0);

  // Old data → ask again a few times. New data arriving changes `meta`, which cancels the timers.
  useEffect(() => {
    if (!meta || !isStale(meta, Date.now())) return;
    const timers = ASK_AGAIN_AFTER_MS.map((ms) => setTimeout(refreshNow, ms));
    const lastAsk = ASK_AGAIN_AFTER_MS[ASK_AGAIN_AFTER_MS.length - 1];
    timers.push(setTimeout(() => setGaveUpOn(meta), lastAsk)); // then stop and show "out of date"
    return () => timers.forEach((timer) => clearTimeout(timer));
  }, [meta, retryCount, refreshNow]);

  function retry() {
    setGaveUpOn(null);
    setRetryCount((count) => count + 1); // re-runs the effect above: ask again from the start
    refreshNow();
  }

  return { ...pairs, checking: meta !== null && gaveUpOn !== meta, retry };
}

// The top origin and target countries. Only fetched while a country's details are open
// (enabled = false passes null as the URL, which fetches nothing).
export function useLocations(layer: Layer, range: DateRange, enabled: boolean) {
  const params = { layer, range, limit: "200" };
  const origins = useJson<LocationsResponse>(
    enabled ? apiUrl("/api/locations", { ...params, role: "origin" }) : null,
  );
  const targets = useJson<LocationsResponse>(
    enabled ? apiUrl("/api/locations", { ...params, role: "target" }) : null,
  );
  return { origins, targets };
}

// ---------- Which page: globe or table ----------

// The page comes from the URL: "#/table" is the table, anything else is the globe.
// Using the URL means the table can be linked to, and the browser's Back button works.
function readPage() {
  return window.location.hash === "#/table" ? "table" : "globe";
}

export function usePage() {
  const [page, setPage] = useState(readPage);

  useEffect(() => {
    const onHashChange = () => setPage(readPage());
    window.addEventListener("hashchange", onHashChange);
    return () => window.removeEventListener("hashchange", onHashChange);
  }, []);

  return page;
}

// ---------- Settings remembered in this browser (localStorage) ----------

// localStorage can be blocked (e.g. some private windows). Then we just don't remember.
function readStored(key: string) {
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
    // not important
  }
}

// Dark / light theme: the saved choice, otherwise the computer's setting.
// Works like useState: const [theme, setTheme] = useTheme()
export function useTheme() {
  const [theme, setTheme] = useState<Theme>(() => {
    const saved = readStored("threatscope:theme");
    if (saved === "dark" || saved === "light") return saved;
    return window.matchMedia("(prefers-color-scheme: light)").matches
      ? "light"
      : "dark";
  });

  // Tailwind's dark: classes switch on the "dark" class of <html> (see index.css)
  useEffect(() => {
    document.documentElement.classList.toggle("dark", theme === "dark");
    document.documentElement.style.colorScheme = theme; // dark scrollbars, form controls, ...
    writeStored("threatscope:theme", theme);
  }, [theme]);

  // "as const" tells TypeScript this is a fixed pair [value, setter], like useState returns
  return [theme, setTheme] as const;
}

// An on/off setting saved in the browser. Works like useState(defaultValue).
export function useStoredFlag(key: string, defaultValue: boolean) {
  const [value, setValue] = useState(() => {
    const saved = readStored(key);
    if (saved === "true") return true;
    if (saved === "false") return false;
    return defaultValue;
  });
  useEffect(() => writeStored(key, String(value)), [key, value]);
  return [value, setValue] as const;
}

// A number setting saved in the browser, kept between min and max. Works like useState(defaultValue).
export function useStoredNumber(
  key: string,
  defaultValue: number,
  min: number,
  max: number,
) {
  const [value, setValue] = useState(() => {
    const saved = readStored(key);
    const number = Number(saved);
    if (saved !== null && number >= min && number <= max) return number;
    return defaultValue;
  });
  useEffect(() => writeStored(key, String(value)), [key, value]);
  return [value, setValue] as const;
}
