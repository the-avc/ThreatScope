import { DATE_RANGES, LAYER_INFO } from '../../lib/layers';
import { fieldLabel } from '../../lib/ui';
import type { DateRange, Layer } from '../../types/api';

/** L3 / L7 switch with a one-line explanation of the selected layer. */
export function LayerSwitch(props: {
  layer: Layer;
  colors: Record<Layer, string>;
  onChange: (layer: Layer) => void;
  /** Compact version for toolbars: no visible label or explanation. */
  compact?: boolean;
}) {
  return (
    <fieldset>
      <legend className={props.compact ? 'sr-only' : `${fieldLabel} mb-1.5`}>Attack layer</legend>
      <div className="grid grid-cols-2 gap-1 rounded-md bg-slate-200/80 p-1 dark:bg-slate-800/80">
        {(['L3', 'L7'] as const).map((l) => (
          <button
            key={l}
            type="button"
            aria-pressed={props.layer === l}
            title={LAYER_INFO[l].summary}
            onClick={() => props.onChange(l)}
            className={`flex items-center gap-1.5 whitespace-nowrap rounded px-2.5 py-1.5 text-xs transition focus-visible:outline-2 focus-visible:outline-sky-500 ${
              props.layer === l
                ? 'bg-white font-semibold text-slate-900 shadow-sm dark:bg-slate-950 dark:text-white'
                : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-white'
            }`}
          >
            <span
              className="size-2 shrink-0 rounded-full"
              style={{ background: props.colors[l] }}
              aria-hidden
            />
            {l} · {LAYER_INFO[l].short}
          </button>
        ))}
      </div>
      {!props.compact && (
        <p className="mt-1.5 text-xs leading-snug text-slate-600 dark:text-slate-400">
          {LAYER_INFO[props.layer].summary}
        </p>
      )}
    </fieldset>
  );
}

export function RangeSelect(props: {
  range: DateRange;
  onChange: (range: DateRange) => void;
  compact?: boolean;
}) {
  return (
    <label className="flex items-center justify-between gap-3">
      <span className={props.compact ? 'sr-only' : fieldLabel}>Date range</span>
      <select
        value={props.range}
        onChange={(e) => props.onChange(e.target.value as DateRange)}
        className="rounded-md border border-slate-300 bg-white px-2 py-1.5 text-xs text-slate-900 focus-visible:outline-2 focus-visible:outline-sky-500 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100"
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
