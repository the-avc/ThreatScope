import { goTo } from '../../hooks/useView';
import type { Centroids } from '../../lib/geo';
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
}

/** Separate page with the same pairs as the globe, as an accessible table. */
export function TablePage(props: Props) {
  const { data } = props;

  return (
    <div className="mx-auto max-w-5xl px-4 py-6">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <button
            type="button"
            onClick={() => goTo('globe')}
            className="mb-3 font-mono text-[11px] uppercase tracking-wider text-slate-600 hover:text-slate-950 dark:text-slate-400 dark:hover:text-white"
          >
            ← Back to globe
          </button>
          <h1 className="font-mono text-lg font-bold tracking-[0.2em] text-slate-900 dark:text-white">
            ATTACK PAIRS
          </h1>
          {data && <SourceTimes meta={data.meta} />}
        </div>
        <div className="flex w-full max-w-sm flex-col gap-3 sm:w-auto">
          <LayerSwitch
            layer={props.layer}
            colors={props.layerColors}
            onChange={props.onLayerChange}
          />
          <RangeSelect range={props.range} onChange={props.onRangeChange} />
        </div>
      </div>

      {props.error ? (
        <div role="alert" className="space-y-2">
          <p className="text-sm text-rose-600 dark:text-rose-400">{props.error}</p>
          <button
            type="button"
            onClick={props.onRetry}
            className="rounded-md border border-slate-300 px-3 py-1 text-xs hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-900"
          >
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

      <p className="mt-8 text-center text-xs text-slate-500">
        Data: Cloudflare Radar (CC BY-NC 4.0) · Country shapes and label points: Natural Earth
        (public domain)
      </p>
    </div>
  );
}
