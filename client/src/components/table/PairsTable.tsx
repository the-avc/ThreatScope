import { formatValue, formatWindow, locationName, unitOf, valueCaption } from '../../lib/format';
import { resolvePoint, type Centroids } from '../../lib/geo';
import { LAYER_INFO } from '../../lib/layers';
import type { Layer, PairObservation, SourceMeta } from '../../types/api';
import type { Selection } from '../../types/ui';

interface Props {
  layer: Layer;
  pairs: PairObservation[];
  meta: SourceMeta;
  centroids: Centroids;
  color: string;
  selectedRank: number | null;
  onSelect: (selection: Selection) => void;
}

/** The same pairs as the globe, as an accessible table. */
export function PairsTable({
  layer,
  pairs,
  meta,
  centroids,
  color,
  selectedRank,
  onSelect,
}: Props) {
  const max = Math.max(...pairs.map((p) => p.value), Number.EPSILON);

  const globeNote = (p: PairObservation) => {
    if (p.originCode === p.targetCode) return 'Ring (same country)';
    const a = resolvePoint(p.originCode, centroids);
    const b = resolvePoint(p.targetCode, centroids);
    if (!a || !b) return 'Not on globe (no coordinates)';
    if (a.placeholder || b.placeholder) return 'Arc from placeholder';
    return 'Arc';
  };

  return (
    <div className="overflow-x-auto rounded-lg border border-slate-300 dark:border-slate-800">
      <table className="w-full min-w-[640px] text-left text-sm">
        <caption className="px-4 py-3 text-left text-xs text-slate-600 dark:text-slate-400">
          Top {pairs.length} {LAYER_INFO[layer].title} attack pairs, {formatWindow(meta)} (UTC).
          Values are shares {valueCaption(meta, layer)} ({meta.normalization.toLowerCase()}, unit:{' '}
          {unitOf(meta)}).
        </caption>
        <thead className="bg-slate-100 font-mono text-[11px] uppercase tracking-wider text-slate-600 dark:bg-slate-900 dark:text-slate-400">
          <tr>
            <th scope="col" className="px-4 py-2">
              Rank
            </th>
            <th scope="col" className="px-4 py-2">
              Origin
            </th>
            <th scope="col" className="px-4 py-2">
              Target
            </th>
            <th scope="col" className="px-4 py-2">
              Share
            </th>
            <th scope="col" className="px-4 py-2">
              On globe
            </th>
          </tr>
        </thead>
        <tbody className="divide-y divide-slate-200 dark:divide-slate-800">
          {pairs.map((p) => (
            <tr
              key={p.rank}
              className={
                p.rank === selectedRank
                  ? 'bg-slate-100 dark:bg-slate-900'
                  : 'hover:bg-slate-50 dark:hover:bg-slate-900/50'
              }
            >
              <td className="px-4 py-1.5 font-mono">{p.rank}</td>
              <td className="px-4 py-1.5">
                <button
                  type="button"
                  className="text-left hover:underline"
                  onClick={() => onSelect({ kind: 'pair', pair: p })}
                >
                  {locationName(p.originCode, p.originName)}{' '}
                  <span className="font-mono text-xs text-slate-500">{p.originCode}</span>
                </button>
              </td>
              <td className="px-4 py-1.5">
                {locationName(p.targetCode, p.targetName)}{' '}
                <span className="font-mono text-xs text-slate-500">{p.targetCode}</span>
              </td>
              <td className="px-4 py-1.5">
                <div className="flex items-center gap-2">
                  <span className="w-20 font-mono">{formatValue(p.value, meta)}</span>
                  <span
                    className="h-1.5 rounded-full"
                    style={{ width: `${Math.max(2, (p.value / max) * 120)}px`, background: color }}
                    aria-hidden
                  />
                </div>
              </td>
              <td className="px-4 py-1.5 text-xs text-slate-500">{globeNote(p)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
