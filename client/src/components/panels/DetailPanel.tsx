import type { JsonState } from '../../hooks/useJson';
import { formatValue, isSpecialLocation, locationName, valueCaption } from '../../lib/format';
import { LAYER_INFO, arcMeaning } from '../../lib/layers';
import { fieldLabel, panel, secondaryButton } from '../../lib/ui';
import type { Layer, LocationsResponse, PairObservation, SourceMeta } from '../../types/api';
import type { Selection } from '../../types/ui';

interface Props {
  selection: Selection;
  layer: Layer;
  color: string;
  pairs: PairObservation[];
  meta: SourceMeta;
  origins: JsonState<LocationsResponse>;
  targets: JsonState<LocationsResponse>;
  onClose: () => void;
  onSelect: (selection: Selection) => void;
}

export function DetailPanel(props: Props) {
  return (
    <aside
      aria-label="Details"
      aria-live="polite"
      className={`${panel} pointer-events-auto flex max-h-full w-full flex-col overflow-hidden text-slate-800 shadow-lg sm:max-w-xs dark:text-slate-200`}
    >
      {props.selection.kind === 'pair' ? (
        <PairDetails {...props} pair={props.selection.pair} />
      ) : (
        <CountryDetails {...props} code={props.selection.code} name={props.selection.name} />
      )}
    </aside>
  );
}

function PanelHeader(props: {
  title: string;
  subtitle: string;
  color: string;
  onClose: () => void;
}) {
  return (
    <div className="flex items-start gap-3 border-b border-slate-200 px-4 py-3 dark:border-slate-800">
      <div className="min-w-0 flex-1">
        <h2 className="text-base font-semibold leading-snug text-slate-900 dark:text-white">
          {props.title}
        </h2>
        <p className="mt-0.5 flex items-center gap-1.5 text-xs text-slate-500 dark:text-slate-400">
          <span className="size-2 shrink-0 rounded-full" style={{ background: props.color }} />
          {props.subtitle}
        </p>
      </div>
      <button
        type="button"
        onClick={props.onClose}
        aria-label="Close details"
        title="Close (Esc)"
        className="-mr-1 rounded p-1 text-slate-500 hover:bg-slate-200 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-sky-500 dark:hover:bg-slate-800 dark:hover:text-white"
      >
        <svg
          viewBox="0 0 24 24"
          className="size-5"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden
        >
          <path d="M6 6l12 12M18 6 6 18" />
        </svg>
      </button>
    </div>
  );
}

function PairDetails({
  pair,
  layer,
  color,
  pairs,
  meta,
  onClose,
  onSelect,
}: Props & { pair: PairObservation }) {
  const origin = locationName(pair.originCode, pair.originName);
  const target = locationName(pair.targetCode, pair.targetName);
  const placeholder = isSpecialLocation(pair.originCode) || isSpecialLocation(pair.targetCode);
  const countries = [
    { code: pair.originCode, name: origin },
    { code: pair.targetCode, name: target },
  ].filter((c, i, all) => all.findIndex((x) => x.code === c.code) === i);

  return (
    <>
      <PanelHeader
        title={`${origin} → ${target}`}
        subtitle={`Rank ${pair.rank} of ${pairs.length} · ${LAYER_INFO[layer].title}`}
        color={color}
        onClose={onClose}
      />
      <div className="space-y-3 overflow-y-auto px-4 py-3 text-sm">
        <p>
          <span className="text-3xl font-semibold tabular-nums" style={{ color }}>
            {formatValue(pair.value, meta)}
          </span>
          <span className="block text-xs text-slate-500 dark:text-slate-400">
            {valueCaption(meta, layer)}
          </span>
        </p>
        <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
          {arcMeaning(layer, origin, target)}.
        </p>
        {placeholder && (
          <p className="rounded bg-slate-100 px-2 py-1.5 text-xs text-slate-600 dark:bg-slate-900 dark:text-slate-400">
            Tor and unknown locations have no geography. On the globe they are drawn from a
            placeholder point in Antarctica.
          </p>
        )}
        <div className="flex gap-2">
          {countries.map((c) => (
            <button
              key={c.code}
              type="button"
              onClick={() => onSelect({ kind: 'country', code: c.code, name: c.name })}
              className={`${secondaryButton} min-w-0 flex-1 truncate`}
            >
              About {c.name}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}

function CountryDetails({
  code,
  name,
  layer,
  color,
  pairs,
  meta,
  origins,
  targets,
  onClose,
  onSelect,
}: Props & { code: string; name: string }) {
  const incoming = pairs.filter((p) => p.targetCode === code);
  const outgoing = pairs.filter((p) => p.originCode === code);

  return (
    <>
      <PanelHeader
        title={locationName(code, name)}
        subtitle={LAYER_INFO[layer].title}
        color={color}
        onClose={onClose}
      />
      <div className="space-y-4 overflow-y-auto px-4 py-3 text-xs">
        <dl className="space-y-1.5">
          <RankRow label="Rank as target" state={targets} code={code} color={color} />
          <RankRow
            label={layer === 'L3' ? 'Rank as data-center location' : 'Rank as source-IP location'}
            state={origins}
            code={code}
            color={color}
          />
        </dl>

        <PairList
          title={`Attacks on ${locationName(code, name)}`}
          note={`${incoming.length} of the top ${pairs.length} pairs`}
          pairs={incoming}
          side="origin"
          meta={meta}
          onSelect={onSelect}
        />
        <PairList
          title={`Attacks from ${locationName(code, name)}`}
          note={`${outgoing.length} of the top ${pairs.length} pairs`}
          pairs={outgoing}
          side="target"
          meta={meta}
          onSelect={onSelect}
        />
        {incoming.length === 0 && outgoing.length === 0 && (
          <p className="text-slate-500 dark:text-slate-400">
            Not part of the top {pairs.length} pairs for this period.
          </p>
        )}
        {isSpecialLocation(code) && (
          <p className="rounded bg-slate-100 px-2 py-1.5 text-slate-600 dark:bg-slate-900 dark:text-slate-400">
            Not a country: drawn from a placeholder point in Antarctica.
          </p>
        )}
      </div>
    </>
  );
}

function RankRow(props: {
  label: string;
  state: JsonState<LocationsResponse>;
  code: string;
  color: string;
}) {
  const { state } = props;
  let content: React.ReactNode;
  if (state.status === 'loading' || state.status === 'idle') content = 'Loading…';
  else if (state.status === 'error') content = 'Unavailable';
  else {
    const entry = state.data.data.find((l) => l.code === props.code);
    content = entry ? (
      <>
        <span className="font-semibold" style={{ color: props.color }}>
          #{entry.rank}
        </span>{' '}
        · {formatValue(entry.value, state.data.meta)}
      </>
    ) : (
      'Not ranked'
    );
  }

  return (
    <div className="flex justify-between gap-2 tabular-nums">
      <dt className="text-slate-500 dark:text-slate-400">{props.label}</dt>
      <dd className="text-right">{content}</dd>
    </div>
  );
}

function PairList(props: {
  title: string;
  note: string;
  pairs: PairObservation[];
  side: 'origin' | 'target';
  meta: SourceMeta;
  onSelect: (selection: Selection) => void;
}) {
  if (props.pairs.length === 0) return null;
  return (
    <section>
      <h3 className={`${fieldLabel} mb-1 flex justify-between gap-2`}>
        {props.title}
        <span className="font-normal">{props.note}</span>
      </h3>
      <ul className="max-h-40 space-y-px overflow-y-auto pr-1">
        {props.pairs.map((p) => {
          const label =
            p.originCode === p.targetCode
              ? 'Within the same country'
              : props.side === 'origin'
                ? `from ${locationName(p.originCode, p.originName)}`
                : `to ${locationName(p.targetCode, p.targetName)}`;
          return (
            <li key={p.rank}>
              <button
                type="button"
                onClick={() => props.onSelect({ kind: 'pair', pair: p })}
                className="flex w-full justify-between gap-2 rounded px-1.5 py-1 text-left hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-sky-500 dark:hover:bg-slate-800"
              >
                <span className="truncate">{label}</span>
                <span className="tabular-nums">{formatValue(p.value, props.meta)}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
