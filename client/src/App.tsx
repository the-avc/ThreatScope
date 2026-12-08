import { useCallback, useEffect, useState } from 'react';
import { ThreatGlobe } from './components/globe/ThreatGlobe';
import { Header } from './components/layout/Header';
import { Legend } from './components/layout/Legend';
import { ThemeToggle } from './components/layout/ThemeToggle';
import { DetailPanel } from './components/panels/DetailPanel';
import { TablePage } from './components/table/TablePage';
import { useGeoData } from './hooks/useGeoData';
import { useLocations, usePairs } from './hooks/usePairs';
import { usePrefersReducedMotion, useStoredFlag, useTheme } from './hooks/usePreferences';
import { goTo, useView } from './hooks/useView';
import { PALETTES } from './lib/theme';
import type { DateRange, Layer } from './types/api';
import type { Selection } from './types/ui';

export default function App() {
  const [theme, setTheme] = useTheme();
  const reducedMotion = usePrefersReducedMotion();
  const view = useView();

  const [layer, setLayer] = useState<Layer>('L7');
  const [range, setRange] = useState<DateRange>('7d');
  const [selection, setSelection] = useState<Selection | null>(null);
  const [animate, setAnimate] = useState(() => !reducedMotion);
  const [rotate, setRotate] = useState(() => !reducedMotion);
  const [resetKey, setResetKey] = useState(0);
  const [glow, setGlow] = useStoredFlag('threatscope:glow', true);

  const pairs = usePairs(layer, range);
  const { countries, centroids } = useGeoData();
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

  // Escape closes the detail panel.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setSelection(null);
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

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
          onSelect={(s) => {
            select(s);
            goTo('globe');
          }}
        />
        <div className="fixed bottom-4 right-4">{themeToggle}</div>
      </>
    );
  }

  const geoReady = countries.status === 'success' && centroids.status === 'success';

  return (
    <main className="fixed inset-0 overflow-hidden" aria-label="Attack globe">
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
        onToggleRotate={() => setRotate((r) => !r)}
        onToggleBloom={() => setGlow((g) => !g)}
        onResetView={() => {
          setSelection(null);
          setResetKey((k) => k + 1);
        }}
      />

      {selection && data && (
        <div className="pointer-events-none absolute bottom-36 left-4 right-4 top-52 z-10 flex items-start sm:right-auto">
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

      <div className="pointer-events-none absolute inset-x-0 bottom-0 z-20 flex items-end justify-between gap-3 p-4">
        <p className="hidden max-w-48 text-[10px] leading-snug text-slate-500 lg:block">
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
          className="pointer-events-auto rounded-md border border-slate-300 px-3 py-1 text-xs hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-900"
        >
          Try again
        </button>
      </div>
    );
  } else if (props.loading) {
    content = (
      <p role="status" className="font-mono text-xs uppercase tracking-widest text-slate-500">
        Loading latest reported observation…
      </p>
    );
  } else if (props.empty) {
    content = <p className="text-sm text-slate-600 dark:text-slate-400">No data available</p>;
  }
  if (!content) return null;

  return (
    <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center">
      <div className="rounded-lg border border-slate-300/70 bg-white/85 px-5 py-3 backdrop-blur dark:border-slate-700/60 dark:bg-slate-950/80">
        {content}
      </div>
    </div>
  );
}
