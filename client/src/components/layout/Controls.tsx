import { DATE_RANGES, LAYER_INFO } from '../../lib/layers';
import type { DateRange, Layer } from '../../types/api';

/** L3 / L7 switch with a one-line explanation of the selected layer. */
export function LayerSwitch(props: {
  layer: Layer;
  colors: Record<Layer, string>;
  onChange: (layer: Layer) => void;
  showSummary?: boolean;
}) {
  return (
    <fieldset>
      <legend className="mb-1 font-mono text-[10px] uppercase tracking-widest text-slate-500">
        Attack layer
      </legend>
      <div className="grid grid-cols-2 gap-1 rounded-md bg-slate-200/70 p-1 dark:bg-slate-800/70">
        {(['L3', 'L7'] as const).map((l) => (
          <button
            key={l}
            type="button"
            aria-pressed={props.layer === l}
            title={LAYER_INFO[l].summary}
            onClick={() => props.onChange(l)}
            className={`rounded px-3 py-1.5 text-left text-xs transition ${
              props.layer === l
                ? 'bg-white font-semibold text-slate-900 shadow dark:bg-slate-950 dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <span
              className="mr-1.5 inline-block size-2 rounded-full"
              style={{ background: props.colors[l] }}
              aria-hidden
            />
            {l} · {LAYER_INFO[l].short}
          </button>
        ))}
      </div>
      {props.showSummary !== false && (
        <p className="mt-1.5 max-w-xs text-[11px] leading-snug text-slate-600 dark:text-slate-400">
          {LAYER_INFO[props.layer].summary}
        </p>
      )}
    </fieldset>
  );
}

export function RangeSelect(props: { range: DateRange; onChange: (range: DateRange) => void }) {
  return (
    <label className="flex items-center justify-between gap-3 text-xs">
      <span className="font-mono text-[10px] uppercase tracking-widest text-slate-500">
        Date range
      </span>
      <select
        value={props.range}
        onChange={(e) => props.onChange(e.target.value as DateRange)}
        className="rounded-md border border-slate-300 bg-white px-2 py-1 text-xs text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
      >
        {DATE_RANGES.map((r) => (
          <option key={r.value} value={r.value}>
            {r.label}
          </option>
        ))}
      </select>
    </label>
  );
}
