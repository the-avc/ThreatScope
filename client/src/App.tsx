import { useCallback, useEffect, useState, useSyncExternalStore } from 'react';
import { DetailPanel } from './components/DetailPanel';
import { Header, ThemeToggle } from './components/Header';
import { Legend } from './components/Legend';
import { ThreatGlobe } from './components/ThreatGlobe';
import {
  useJson,
  useLocations,
  usePairs,
  usePrefersReducedMotion,
  useStoredFlag,
  useStoredNumber,
  useTheme,
} from './lib/hooks';
import { PALETTES } from './lib/theme';
import { panel, secondaryButton } from './lib/utils';
import { TablePage } from './pages/TablePage';
import type { Centroids, CountryCollection, DateRange, Layer, Selection } from './types';

// Which page to show comes from the URL hash (#/table), so pages can be linked and Back works
function subscribeToHash(onChange: () => void) {
  window.addEventListener('hashchange', onChange);
  return () => window.removeEventListener('hashchange', onChange);
}
const showGlobe = () => (window.location.hash = '#/');

export default function App() {
  const [theme, setTheme] = useTheme();
  const reducedMotion = usePrefersReducedMotion();
  const view = useSyncExternalStore(subscribeToHash, () =>
    window.location.hash === '#/table' ? 'table' : 'globe',
  );

  const [layer, setLayer] = useState<Layer>('L7');
  const [range, setRange] = useState<DateRange>('7d');
  const [selection, setSelection] = useState<Selection | null>(null);
  const [animate, setAnimate] = useState(() => !reducedMotion);
  const [rotate, setRotate] = useState(() => !reducedMotion);
  const [resetKey, setResetKey] = useState(0);
  const [glow, setGlow] = useStoredFlag('threatscope:glow', true);
  const [speed, setSpeed] = useStoredNumber('threatscope:speed', 1, 0.25, 2);

  const pairs = usePairs(layer, range);
  // Country shapes and label points (Natural Earth, in /public)
  const countries = useJson<CountryCollection>('/countries-110m.geojson');
  const centroids = useJson<Centroids>('/country-centroids.json');
  const { origins, targets } = useLocations(layer, range, selection?.kind === 'country');

  const palette = PALETTES[theme];
  const color = palette.layer[layer];
  const data = pairs.status === 'success' ? pairs.data : null;

  const select = useCallback((next: Selection) => {
    setSelection(next);
    setRotate(false);
  }, []);
  const stopRotation = useCallback(() => setRotate(false), []);

  const changeLayer = (next: Layer) => {
    setLayer(next);
    // A pinned pair belongs to the old layer; a pinned country still makes sense.
    setSelection((s) => (s?.kind === 'pair' ? null : s));
  };
  const changeRange = (next: DateRange) => {
    setRange(next);
    setSelection((s) => (s?.kind === 'pair' ? null : s));
  };

  // Escape closes the detail panel on the globe, and goes back to the globe from the table.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (document.querySelector('dialog[open]')) return; // Esc closes the dialog only
      if (view === 'table') showGlobe();
      else setSelection(null);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [view]);

  const themeToggle = (
    <ThemeToggle
      theme={theme}
      onToggle={() => setTheme((t) => (t === 'dark' ? 'light' : 'dark'))}
    />
  );

  if (view === 'table') {
    return (
      <>
        <TablePage
          layer={layer}
          range={range}
          layerColors={palette.layer}
          data={data}
          loading={pairs.status === 'loading'}
          error={pairs.status === 'error' ? pairs.error : null}
          centroids={centroids.status === 'success' ? centroids.data : null}
          selectedRank={selection?.kind === 'pair' ? selection.pair.rank : null}
          onLayerChange={changeLayer}
          onRangeChange={changeRange}
          onRetry={pairs.reload}
          dataChecking={pairs.checking}
          onRefreshData={pairs.retry}
          onSelect={(s) => {
            select(s);
            showGlobe();
          }}
          themeToggle={themeToggle}
        />
      </>
    );
  }

  const geoReady = countries.status === 'success' && centroids.status === 'success';

  return (
    <main className="globe-backdrop fixed inset-0 overflow-hidden" aria-label="Attack globe">
      {geoReady && (
        <ThreatGlobe
          key={resetKey}
          layer={layer}
          pairs={data?.data ?? []}
          meta={data?.meta ?? null}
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
        loading={pairs.status === 'loading' || (!geoReady && centroids.status !== 'error')}
        error={
          pairs.status === 'error'
            ? pairs.error
            : countries.status === 'error' || centroids.status === 'error'
              ? 'Could not load map data.'
              : null
        }
        empty={data !== null && data.data.length === 0}
        onRetry={pairs.reload}
      />

      <Header
        layer={layer}
        range={range}
        meta={data?.meta ?? null}
        layerColors={palette.layer}
        animate={animate}
        rotate={rotate}
        bloom={glow}
        bloomAvailable={palette.bloom !== null}
        onLayerChange={changeLayer}
        onRangeChange={changeRange}
        onToggleAnimate={() => setAnimate((a) => !a)}
        speed={speed}
        onSpeedChange={setSpeed}
        onToggleRotate={() => setRotate((r) => !r)}
        onToggleBloom={() => setGlow((g) => !g)}
        dataChecking={pairs.checking}
        onRefreshData={pairs.retry}
        onResetView={() => {
          setSelection(null);
          setResetKey((k) => k + 1);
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

      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex items-end justify-between gap-3 p-3 sm:p-4">
        <p className="hidden max-w-48 text-[11px] leading-snug text-slate-500 lg:block dark:text-slate-400">
          Data: Cloudflare Radar (CC BY-NC 4.0)
          <br />
          Map: Natural Earth (public domain)
        </p>
        <Legend
          layer={layer}
          color={color}
          meta={data?.meta ?? null}
          pairCount={data?.data.length ?? 0}
        />
        {themeToggle}
      </div>
    </main>
  );
}

function StatusOverlay(props: {
  loading: boolean;
  error: string | null;
  empty: boolean;
  onRetry: () => void;
}) {
  let content: React.ReactNode = null;
  if (props.error) {
    content = (
      <div role="alert" className="space-y-2 text-center">
        <p className="text-sm text-rose-600 dark:text-rose-400">{props.error}</p>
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
    content = <p className="text-sm text-slate-600 dark:text-slate-400">No data available</p>;
  }
  if (!content) return null;

  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
      <div className={`${panel} px-5 py-3`}>{content}</div>
    </div>
  );
}
