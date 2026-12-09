import { LayerSwitch, RangeSelect, SourceTimes } from '../components/Header';
import {
  LAYER_INFO,
  formatValue,
  formatWindow,
  locationName,
  primaryButton,
  resolvePoint,
  secondaryButton,
  unitOf,
  valueCaption,
} from '../lib/utils';
import type {
  Centroids,
  DateRange,
  Layer,
  PairObservation,
  PairsResponse,
  Selection,
  SourceMeta,
} from '../types';

interface Props {
  layer: Layer;
  range: DateRange;
  layerColors: Record<Layer, string>;
  data: PairsResponse | null;
  loading: boolean;
  error: string | null;
  centroids: Centroids | null;
  selectedRank: number | null;
  onLayerChange: (layer: Layer) => void;
  onRangeChange: (range: DateRange) => void;
  onSelect: (selection: Selection) => void;
  onRetry: () => void;
  dataChecking: boolean;
  onRefreshData: () => void;
  // The dark/light switch, shown in the top bar.
  themeToggle: React.ReactNode;
}

// Separate page with the same pairs as the globe, as an accessible table.
export function TablePage(props: Props) {
  const { data } = props;

  return (
    <div className="min-h-dvh">
      {/* Stays at the top while scrolling, so the way back is always visible. */}
      <header className="sticky top-0 z-20 border-b border-slate-300/80 bg-slate-100/95 backdrop-blur-sm dark:border-slate-800 dark:bg-[#05080f]/95">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
          <a href="#/" className={primaryButton} title="Back to the globe (Esc)">
            <svg
              viewBox="0 0 24 24"
              className="size-4"
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden
            >
              <path d="M19 12H5M11 18l-6-6 6-6" />
            </svg>
            Back to globe
          </a>
          <h1 className="text-base font-semibold text-slate-900 dark:text-white">
            All attack pairs
          </h1>
          <div className="ml-auto sm:order-last sm:ml-0">{props.themeToggle}</div>
          <div className="flex w-full items-center gap-2 sm:ml-auto sm:w-auto">
            <LayerSwitch
              layer={props.layer}
              colors={props.layerColors}
              onChange={props.onLayerChange}
              compact
            />
            <RangeSelect range={props.range} onChange={props.onRangeChange} compact />
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-5">
        <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
          {data && (
            <SourceTimes
              meta={data.meta}
              checking={props.dataChecking}
              onRefresh={props.onRefreshData}
            />
          )}
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Select a row to see that pair on the globe.
          </p>
        </div>

        {props.error ? (
          <div role="alert" className="space-y-2">
            <p className="text-sm text-rose-600 dark:text-rose-400">{props.error}</p>
            <button type="button" onClick={props.onRetry} className={secondaryButton}>
              Try again
            </button>
          </div>
        ) : props.loading || !props.centroids ? (
          <p role="status" className="text-sm text-slate-600 dark:text-slate-400">
            Loading…
          </p>
        ) : !data || data.data.length === 0 ? (
          <p className="text-sm text-slate-600 dark:text-slate-400">No data available</p>
        ) : (
          <PairsTable
            layer={props.layer}
            pairs={data.data}
            meta={data.meta}
            centroids={props.centroids}
            color={props.layerColors[props.layer]}
            selectedRank={props.selectedRank}
            onSelect={props.onSelect}
          />
        )}

        <p className="mt-8 pb-16 text-center text-xs text-slate-500 dark:text-slate-400">
          Data: Cloudflare Radar (CC BY-NC 4.0) · Country shapes and label points: Natural Earth
          (public domain)
        </p>
      </main>
    </div>
  );
}

interface TableProps {
  layer: Layer;
  pairs: PairObservation[];
  meta: SourceMeta;
  centroids: Centroids;
  color: string;
  selectedRank: number | null;
  onSelect: (selection: Selection) => void;
}

// The pairs as a table (the same data as the globe)
function PairsTable({ layer, pairs, meta, centroids, color, selectedRank, onSelect }: TableProps) {
  const max = Math.max(...pairs.map((p) => p.value), Number.EPSILON);

  // Only the unusual cases need a note; a normal pair is simply an arc.
  const globeNote = (p: PairObservation) => {
    if (p.originCode === p.targetCode) return 'Shown as a ring';
    const a = resolvePoint(p.originCode, centroids);
    const b = resolvePoint(p.targetCode, centroids);
    if (!a || !b) return 'Not on the globe';
    if (a.placeholder || b.placeholder) return 'From placeholder point';
    return null;
  };

  return (
    <div className="rounded-lg border border-slate-300 bg-white dark:border-slate-800 dark:bg-slate-950/60">
      <p
        aria-hidden
        className="border-b border-slate-200 px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400"
      >
        Top {pairs.length} {LAYER_INFO[layer].title} attack pairs, {formatWindow(meta)}. Each value
        is a share {valueCaption(meta, layer)} (unit: {unitOf(meta)}).
      </p>
      {/* Phones scroll the table sideways; larger screens fit it and keep the titles sticky. */}
      <div className="overflow-x-auto sm:overflow-x-visible">
        <table className="w-full text-left text-sm sm:whitespace-nowrap">
          <caption className="sr-only">
            Top {pairs.length} {LAYER_INFO[layer].title} attack pairs, {formatWindow(meta)}. Each
            value is a share {valueCaption(meta, layer)} (unit: {unitOf(meta)}).
          </caption>
          {/* The column titles stay visible under the sticky page header (69px tall) while scrolling. */}
          <thead className="text-xs text-slate-600 sm:sticky sm:top-17.25 sm:z-10 dark:text-slate-400">
            <tr>
              <th
                scope="col"
                className="w-14 bg-slate-100 px-2 py-2 sm:px-4 font-medium dark:bg-slate-900"
              >
                Rank
              </th>
              <th
                scope="col"
                className="bg-slate-100 px-2 py-2 sm:px-4 font-medium dark:bg-slate-900"
              >
                Origin
              </th>
              <th
                scope="col"
                className="bg-slate-100 px-2 py-2 sm:px-4 font-medium dark:bg-slate-900"
              >
                Target
              </th>
              <th
                scope="col"
                className="bg-slate-100 px-2 py-2 sm:px-4 font-medium dark:bg-slate-900"
              >
                Share
              </th>
              <th
                scope="col"
                className="hidden bg-slate-100 px-2 py-2 text-right font-medium sm:table-cell sm:px-4 dark:bg-slate-900"
              >
                <span className="sr-only">Show on globe</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {pairs.map((p) => {
              const note = globeNote(p);
              const selected = p.rank === selectedRank;
              return (
                <tr
                  key={p.rank}
                  onClick={() => onSelect({ kind: 'pair', pair: p })}
                  className={`group cursor-pointer ${
                    selected
                      ? 'bg-sky-50 dark:bg-sky-950/40'
                      : 'hover:bg-slate-50 dark:hover:bg-slate-900/60'
                  }`}
                >
                  <td className="px-2 py-2 sm:px-4 tabular-nums text-slate-500 dark:text-slate-400">
                    {p.rank}
                  </td>
                  <td className="px-2 py-2 sm:px-4">
                    {locationName(p.originCode, p.originName)}{' '}
                    <span className="hidden text-xs text-slate-400 sm:inline dark:text-slate-500">
                      {p.originCode}
                    </span>
                  </td>
                  <td className="px-2 py-2 sm:px-4">
                    {locationName(p.targetCode, p.targetName)}{' '}
                    <span className="hidden text-xs text-slate-400 sm:inline dark:text-slate-500">
                      {p.targetCode}
                    </span>
                  </td>
                  <td className="px-2 py-2 sm:px-4">
                    <div className="flex items-center gap-3">
                      <span className="w-14 whitespace-nowrap text-right tabular-nums">
                        {formatValue(p.value, meta)}
                      </span>
                      <span
                        className="hidden h-1.5 rounded-full sm:block"
                        style={{
                          width: `${Math.max(2, (p.value / max) * 110)}px`,
                          background: color,
                        }}
                        aria-hidden
                      />
                    </div>
                  </td>
                  <td className="hidden px-2 py-2 text-right sm:table-cell sm:px-4">
                    <span className="mr-3 text-xs text-slate-400 dark:text-slate-500">{note}</span>
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onSelect({ kind: 'pair', pair: p });
                      }}
                      aria-label={`Show ${locationName(p.originCode, p.originName)} to ${locationName(p.targetCode, p.targetName)} on the globe`}
                      className={`rounded px-2 py-1 text-xs font-medium text-sky-700 transition group-hover:opacity-100 hover:bg-sky-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-sky-500 dark:text-sky-400 dark:hover:bg-sky-950 ${selected ? 'opacity-100' : 'opacity-0'}`}
                    >
                      Show on globe →
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </div>
  );
}
