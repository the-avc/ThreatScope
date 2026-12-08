import { goTo } from '../../hooks/useView';
import type { Centroids } from '../../lib/geo';
import { primaryButton, secondaryButton } from '../../lib/ui';
import type { DateRange, Layer, PairsResponse } from '../../types/api';
import type { Selection } from '../../types/ui';
import { LayerSwitch, RangeSelect } from '../layout/Controls';
import { SourceTimes } from '../layout/Header';
import { PairsTable } from './PairsTable';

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
  /** The dark/light switch, shown in the top bar. */
  themeToggle: React.ReactNode;
}

/** Separate page with the same pairs as the globe, as an accessible table. */
export function TablePage(props: Props) {
  const { data } = props;

  return (
    <div className="min-h-dvh">
      {/* Stays at the top while scrolling, so the way back is always visible. */}
      <header className="sticky top-0 z-20 border-b border-slate-300/80 bg-slate-100/95 backdrop-blur-sm dark:border-slate-800 dark:bg-[#05080f]/95">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-x-4 gap-y-2 px-4 py-3">
          <button
            type="button"
            onClick={() => goTo('globe')}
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
          </button>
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
