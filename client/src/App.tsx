import { useCallback, useEffect, useState } from "react";
import { DetailPanel } from "./components/DetailPanel";
import { Header, ThemeToggle } from "./components/Header";
import { Legend } from "./components/Legend";
import { ThreatGlobe } from "./components/ThreatGlobe";
import {
  useJson,
  useLocations,
  usePage,
  usePairs,
  useStoredFlag,
  useStoredNumber,
  useTheme,
} from "./lib/hooks";
import { PALETTES } from "./lib/theme";
import { CopyrightLine } from "./components/Legend";
import { panel, secondaryButton } from "./lib/utils";
import { TablePage } from "./pages/TablePage";
import type {
  Centroids,
  CountryCollection,
  DateRange,
  Layer,
  Selection,
} from "./types";

// The whole app. It holds the shared state (layer, range, what's selected, display settings),
// loads the data, and shows either the globe page or the table page.

// People who asked their computer for less motion start with animation and spin turned off
const prefersReducedMotion = window.matchMedia(
  "(prefers-reduced-motion: reduce)",
).matches;

// Go to the globe page (changing the URL's #... makes usePage switch pages)
function showGlobe() {
  window.location.hash = "#/";
}

export default function App() {
  const page = usePage(); // 'globe' or 'table'
  const [theme, setTheme] = useTheme();

  // What the visitor is looking at
  const [layer, setLayer] = useState<Layer>("L7");
  const [range, setRange] = useState<DateRange>("7d");
  const [selection, setSelection] = useState<Selection | null>(null); // the open detail panel

  // Display settings (glow and speed are remembered in the browser)
  const [animate, setAnimate] = useState(!prefersReducedMotion);
  const [rotate, setRotate] = useState(!prefersReducedMotion);
  const [glow, setGlow] = useStoredFlag("threatscope:glow", true);
  const [speed, setSpeed] = useStoredNumber("threatscope:speed", 1, 0.25, 2);
  // "Reset view" bumps this number. It is used as the globe's `key`, and when a key changes
  // React throws the old globe away and builds a fresh one (camera back to the start).
  const [globeKey, setGlobeKey] = useState(0);

  // Data
  const pairs = usePairs(layer, range); // the attack pairs, from our API
  const countries = useJson<CountryCollection>("/countries-110m.geojson"); // country shapes (in /public)
  const centroids = useJson<Centroids>("/country-centroids.json"); // country label points (in /public)
  const { origins, targets } = useLocations(
    layer,
    range,
    selection?.kind === "country",
  );

  const palette = PALETTES[theme];
  const color = palette.layer[layer];
  const data = pairs.data; // { meta, data: [...pairs] }, or null while loading

  // Selecting something opens its details and stops the spin.
  // useCallback keeps these the same functions between renders, so the globe doesn't redo work.
  const select = useCallback((next: Selection) => {
    setSelection(next);
    setRotate(false);
  }, []);
  const stopRotation = useCallback(() => setRotate(false), []);

  // A selected pair belongs to the old layer/range, so close it. A selected country still makes sense.
  function closePairSelection() {
    if (selection?.kind === "pair") setSelection(null);
  }
  function changeLayer(next: Layer) {
    setLayer(next);
    closePairSelection();
  }
  function changeRange(next: DateRange) {
    setRange(next);
    closePairSelection();
  }

  // Esc closes the detail panel on the globe page, and goes back to the globe from the table
  useEffect(() => {
    function onKeyDown(event: KeyboardEvent) {
      if (event.key !== "Escape") return;
      if (document.querySelector("dialog[open]")) return; // the About dialog is open: Esc closes only that
      if (page === "table") showGlobe();
      else setSelection(null);
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [page]);

  const themeToggle = (
    <ThemeToggle
      theme={theme}
      onToggle={() => setTheme(theme === "dark" ? "light" : "dark")}
    />
  );

  // ---------- Table page ----------
  if (page === "table") {
    return (
      <TablePage
        layer={layer}
        range={range}
        layerColors={palette.layer}
        data={data}
        loading={pairs.loading}
        error={pairs.error}
        centroids={centroids.data}
        selectedRank={selection?.kind === "pair" ? selection.pair.rank : null}
        dataChecking={pairs.checking}
        themeToggle={themeToggle}
        onLayerChange={changeLayer}
        onRangeChange={changeRange}
        onRetry={pairs.reload}
        onRefreshData={pairs.retry}
        onSelect={(next) => {
          select(next);
          showGlobe(); // a clicked row is shown on the globe
        }}
      />
    );
  }

  // ---------- Globe page ----------
  const mapReady = countries.data !== null && centroids.data !== null;
  const mapError = countries.error !== null || centroids.error !== null;

  let statusError = null;
  if (pairs.error) statusError = pairs.error;
  else if (mapError) statusError = "Could not load map data.";

  // "Try again" reloads whatever failed
  function retryFailed() {
    if (pairs.error) pairs.reload();
    if (countries.error) countries.reload();
    if (centroids.error) centroids.reload();
  }

  return (
    <main
      className="globe-backdrop fixed inset-0 overflow-hidden"
      aria-label="Attack globe"
    >
      {countries.data && centroids.data && (
        <ThreatGlobe
          key={globeKey}
          layer={layer}
          pairs={data ? data.data : []}
          meta={data ? data.meta : null}
          countries={countries.data.features}
          centroids={centroids.data}
          palette={palette}
          selection={selection}
          animate={animate}
          speed={speed}
          rotate={rotate}
          glow={glow}
          onSelect={select}
          onUserInteract={stopRotation}
        />
      )}

      <StatusOverlay
        loading={pairs.loading || (!mapReady && !mapError)}
        error={statusError}
        empty={data !== null && data.data.length === 0}
        onRetry={retryFailed}
      />

      <Header
        layer={layer}
        range={range}
        meta={data ? data.meta : null}
        layerColors={palette.layer}
        animate={animate}
        rotate={rotate}
        glow={glow}
        glowAvailable={palette.bloom !== null}
        speed={speed}
        dataChecking={pairs.checking}
        onLayerChange={changeLayer}
        onRangeChange={changeRange}
        onToggleAnimate={() => setAnimate(!animate)}
        onToggleRotate={() => setRotate(!rotate)}
        onToggleGlow={() => setGlow(!glow)}
        onSpeedChange={setSpeed}
        onRefreshData={pairs.retry}
        onResetView={() => {
          setSelection(null);
          setGlobeKey(globeKey + 1);
        }}
      />

      {selection && data && (
        // Phones: a sheet at the bottom of the screen. Larger screens: a panel on the left.
        <div className="pointer-events-none absolute inset-x-0 bottom-0 z-30 flex max-h-[55dvh] items-end p-3 sm:inset-x-auto sm:bottom-32 sm:left-4 sm:top-56 sm:max-h-none sm:items-start sm:p-0">
          <DetailPanel
            selection={selection}
            layer={layer}
            color={color}
            pairs={data.data}
            meta={data.meta}
            origins={origins}
            targets={targets}
            onClose={() => setSelection(null)}
            onSelect={select}
          />
        </div>
      )}

      {/* Bottom row: credits (large screens), legend, theme button */}
      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex items-end justify-between gap-3 p-3 sm:p-4">
        <div className="pointer-events-auto hidden max-w-56 text-[11px] leading-snug text-slate-500 lg:block dark:text-slate-400">
          <CopyrightLine />
          <p className="mt-1">
            Data: Cloudflare Radar (CC BY-NC 4.0)
            <br />
            Map: Natural Earth (public domain)
          </p>
        </div>
        <Legend
          layer={layer}
          color={color}
          meta={data ? data.meta : null}
          pairCount={data ? data.data.length : 0}
        />
        {themeToggle}
      </div>
    </main>
  );
}

// The message in the middle of the globe page: an error (with "Try again"), "Loading…",
// or "No data available". Shows nothing when everything is fine.
function StatusOverlay(props: {
  loading: boolean;
  error: string | null;
  empty: boolean;
  onRetry: () => void;
}) {
  let content = null;
  if (props.error) {
    content = (
      <div role="alert" className="space-y-2 text-center">
        <p className="text-sm text-rose-600 dark:text-rose-400">
          {props.error}
        </p>
        <button
          type="button"
          onClick={props.onRetry}
          className={`${secondaryButton} pointer-events-auto`}
        >
          Try again
        </button>
      </div>
    );
  } else if (props.loading) {
    content = (
      <p role="status" className="text-sm text-slate-600 dark:text-slate-400">
        Loading attack data…
      </p>
    );
  } else if (props.empty) {
    content = (
      <p className="text-sm text-slate-600 dark:text-slate-400">
        No data available
      </p>
    );
  }

  if (!content) return null;
  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
      <div className={`${panel} px-5 py-3`}>{content}</div>
    </div>
  );
}
