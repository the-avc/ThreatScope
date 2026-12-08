import { unitOf } from '../../lib/format';
import { LAYER_INFO } from '../../lib/layers';
import type { Layer, SourceMeta } from '../../types/api';

interface Props {
  layer: Layer;
  color: string;
  meta: SourceMeta | null;
  pairCount: number;
}

export function Legend({ layer, color, meta, pairCount }: Props) {
  return (
    <aside
      aria-label="Legend"
      className="pointer-events-auto rounded-lg border border-slate-300/70 bg-white/80 px-4 py-2 text-[11px] text-slate-700 shadow-sm backdrop-blur dark:border-slate-700/60 dark:bg-slate-950/70 dark:text-slate-300"
    >
      <ul className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1">
        <li className="flex items-center gap-2">
          <span className="h-0.5 w-6 rounded" style={{ background: color }} aria-hidden />
          {LAYER_INFO[layer].title}: reported origin → target share
        </li>
        <li>
          Width = share of {meta ? unitOf(meta) : 'traffic'} (top {pairCount} pairs)
        </li>
        <li className="flex items-center gap-2">
          <span
            className="inline-block size-3 rounded-full border-2"
            style={{ borderColor: color }}
            aria-hidden
          />
          Ring = target country
        </li>
        <li className="flex items-center gap-2">
          <span className="h-0.5 w-6 rounded bg-slate-400" aria-hidden />
          Grey = Tor / unknown (placeholder point in Antarctica)
        </li>
      </ul>
      <p className="mt-1 text-center text-slate-500">
        Aggregated observations for the selected window. Not live traffic.
      </p>
    </aside>
  );
}
