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

  /** Only the unusual cases need a note; a normal pair is simply an arc. */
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
          <thead className="text-xs text-slate-600 sm:sticky sm:top-[69px] sm:z-10 dark:text-slate-400">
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
