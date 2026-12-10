import { LayerSwitch, RangeSelect, SourceTimes } from "../components/Header";
import { CopyrightLine } from "../components/Legend";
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
} from "../lib/utils";
import type {
  Centroids,
  DateRange,
  Layer,
  PairObservation,
  PairsResponse,
  Selection,
  SourceMeta,
} from "../types";

// The table page (#/table): the same pairs as the globe, as a plain, accessible table.
// Clicking a row goes back to the globe with that pair selected.

interface Props {
  layer: Layer;
  range: DateRange;
  layerColors: { L3: string; L7: string };
  data: PairsResponse | null; // null while loading
  loading: boolean;
  error: string | null;
  centroids: Centroids | null; // only used for the "Not on the globe" notes
  selectedRank: number | null; // the pair selected on the globe, highlighted here
  dataChecking: boolean;
  themeToggle: React.ReactNode; // the dark/light button, made in App.tsx
  onLayerChange: (layer: Layer) => void;
  onRangeChange: (range: DateRange) => void;
  onSelect: (selection: Selection) => void;
  onRetry: () => void;
  onRefreshData: () => void;
}

export function TablePage(props: Props) {
  const { data } = props;

  // What to show in the main area: an error, "Loading…", "No data", or the table
  let content;
  if (props.error) {
    content = (
      <div role="alert" className="space-y-2">
        <p className="text-sm text-rose-600 dark:text-rose-400">
          {props.error}
        </p>
        <button
          type="button"
          onClick={props.onRetry}
          className={secondaryButton}
        >
          Try again
        </button>
      </div>
    );
  } else if (props.loading || !data) {
    content = (
      <p role="status" className="text-sm text-slate-600 dark:text-slate-400">
        Loading…
      </p>
    );
  } else if (data.data.length === 0) {
    content = (
      <p className="text-sm text-slate-600 dark:text-slate-400">
        No data available
      </p>
    );
  } else {
    content = (
      <PairsTable
        layer={props.layer}
        pairs={data.data}
        meta={data.meta}
        centroids={props.centroids}
        color={props.layerColors[props.layer]}
        selectedRank={props.selectedRank}
        onSelect={props.onSelect}
      />
    );
  }

  return (
    <div className="min-h-dvh">
      {/* Top bar. It stays at the top while scrolling, so the way back is always visible. */}
      <header className="sticky top-0 z-20 border-b border-slate-300/80 bg-slate-100/95 backdrop-blur-sm dark:border-slate-800 dark:bg-[#05080f]/95">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
          <a
            href="#/"
            className={primaryButton}
            title="Back to the globe (Esc)"
          >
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
          <div className="ml-auto sm:order-last sm:ml-0">
            {props.themeToggle}
          </div>
          <div className="flex w-full items-center gap-2 sm:ml-auto sm:w-auto">
            <LayerSwitch
              layer={props.layer}
              colors={props.layerColors}
              onChange={props.onLayerChange}
              compact
            />
            <RangeSelect
              range={props.range}
              onChange={props.onRangeChange}
              compact
            />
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

        {content}

        <footer className="mt-8 space-y-1 pb-16 text-center text-xs text-slate-500 dark:text-slate-400">
          <CopyrightLine />
          <p>
            Data: Cloudflare Radar (CC BY-NC 4.0) · Country shapes and label
            points: Natural Earth (public domain)
          </p>
        </footer>
      </main>
    </div>
  );
}

// Shared classes for the column titles
const headCell = "bg-slate-100 px-2 py-2 font-medium sm:px-4 dark:bg-slate-900";
const cell = "px-2 py-2 sm:px-4";

// The pairs as a table
function PairsTable(props: {
  layer: Layer;
  pairs: PairObservation[];
  meta: SourceMeta;
  centroids: Centroids | null;
  color: string;
  selectedRank: number | null;
  onSelect: (selection: Selection) => void;
}) {
  const { layer, pairs, meta, centroids } = props;
  const biggestValue = Math.max(...pairs.map((p) => p.value), Number.EPSILON); // for the bar widths
  const description = `Top ${pairs.length} ${LAYER_INFO[layer].title} attack pairs, ${formatWindow(meta)}. Each value is a share ${valueCaption(meta, layer)} (unit: ${unitOf(meta)}).`;

  // A note for the unusual rows only (a normal pair is simply an arc on the globe)
  function globeNote(pair: PairObservation) {
    if (pair.originCode === pair.targetCode) return "Shown as a ring";
    if (!centroids) return null; // map file not loaded: no note
    const start = resolvePoint(pair.originCode, centroids);
    const end = resolvePoint(pair.targetCode, centroids);
    if (!start || !end) return "Not on the globe";
    if (start.placeholder || end.placeholder) return "From placeholder point";
    return null;
  }

  return (
    <div className="rounded-lg border border-slate-300 bg-white dark:border-slate-800 dark:bg-slate-950/60">
      {/* Shown on screen; screen readers get the same text from the table's <caption> */}
      <p
        aria-hidden
        className="border-b border-slate-200 px-4 py-3 text-xs text-slate-600 dark:border-slate-800 dark:text-slate-400"
      >
        {description}
      </p>
      {/* Narrow screens scroll the table sideways. Large screens (lg) fit it, which lets the
          column titles stick under the page header while scrolling. */}
      <div className="overflow-x-auto lg:overflow-x-visible">
        <table className="w-full text-left text-sm sm:whitespace-nowrap">
          <caption className="sr-only">{description}</caption>
          {/* lg:top-17.25 = just below the sticky page header (69px tall; one row on large screens) */}
          <thead className="text-xs text-slate-600 lg:sticky lg:top-17.25 lg:z-10 dark:text-slate-400">
            <tr>
              <th scope="col" className={`w-14 ${headCell}`}>
                Rank
              </th>
              <th scope="col" className={headCell}>
                Origin
              </th>
              <th scope="col" className={headCell}>
                Target
              </th>
              <th scope="col" className={headCell}>
                Share
              </th>
              <th
                scope="col"
                className={`hidden text-right sm:table-cell ${headCell}`}
              >
                <span className="sr-only">Show on globe</span>
              </th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
            {pairs.map((pair) => {
              const origin = locationName(pair.originCode, pair.originName);
              const target = locationName(pair.targetCode, pair.targetName);
              const selected = pair.rank === props.selectedRank;
              const showOnGlobe = () => props.onSelect({ kind: "pair", pair });

              return (
                <tr
                  key={pair.rank}
                  onClick={showOnGlobe}
                  className={`group cursor-pointer ${
                    selected
                      ? "bg-sky-50 dark:bg-sky-950/40"
                      : "hover:bg-slate-50 dark:hover:bg-slate-900/60"
                  }`}
                >
                  <td
                    className={`${cell} tabular-nums text-slate-500 dark:text-slate-400`}
                  >
                    {pair.rank}
                  </td>
                  <td className={cell}>
                    {origin}{" "}
                    <span className="hidden text-xs text-slate-400 sm:inline dark:text-slate-500">
                      {pair.originCode}
                    </span>
                  </td>
                  <td className={cell}>
                    {target}{" "}
                    <span className="hidden text-xs text-slate-400 sm:inline dark:text-slate-500">
                      {pair.targetCode}
                    </span>
                  </td>
                  <td className={cell}>
                    <div className="flex items-center gap-3">
                      <span className="w-14 whitespace-nowrap text-right tabular-nums">
                        {formatValue(pair.value, meta)}
                      </span>
                      {/* A small bar: longer = bigger share (at least 2px so it's always visible) */}
                      <span
                        className="hidden h-1.5 rounded-full sm:block"
                        style={{
                          width: `${Math.max(2, (pair.value / biggestValue) * 110)}px`,
                          background: props.color,
                        }}
                        aria-hidden
                      />
                    </div>
                  </td>
                  <td className={`hidden text-right sm:table-cell ${cell}`}>
                    <span className="mr-3 text-xs text-slate-400 dark:text-slate-500">
                      {globeNote(pair)}
                    </span>
                    {/* A real button, so keyboard users can reach it (rows can't be focused).
                        It appears when the row is hovered, focused or selected. */}
                    <button
                      type="button"
                      onClick={(event) => {
                        event.stopPropagation(); // don't also trigger the row's onClick
                        showOnGlobe();
                      }}
                      aria-label={`Show ${origin} to ${target} on the globe`}
                      className={`rounded px-2 py-1 text-xs font-medium text-sky-700 transition group-hover:opacity-100 hover:bg-sky-100 focus-visible:opacity-100 focus-visible:outline-2 focus-visible:outline-sky-500 dark:text-sky-400 dark:hover:bg-sky-950 ${selected ? "opacity-100" : "opacity-0"}`}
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
