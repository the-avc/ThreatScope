import type { JsonState } from '../../hooks/useJson';
import {
  formatDateTime,
  formatValue,
  formatWindow,
  isSpecialLocation,
  locationName,
  valueCaption,
} from '../../lib/format';
import { LAYER_INFO, arcMeaning, originRoleLabel } from '../../lib/layers';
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
      className="pointer-events-auto w-full max-w-xs overflow-hidden rounded-lg border border-slate-300/70 bg-white/90 text-slate-800 shadow-lg backdrop-blur dark:border-slate-700/60 dark:bg-slate-950/85 dark:text-slate-200"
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
      <div className="min-w-0 flex-1 text-center">
        <h2 className="truncate font-mono text-base font-bold uppercase tracking-wider text-slate-900 dark:text-white">
          {props.title}
        </h2>
        <p
          className="font-mono text-[11px] uppercase tracking-wider"
          style={{ color: props.color }}
        >
          {props.subtitle}
        </p>
      </div>
      <button
        type="button"
        onClick={props.onClose}
        aria-label="Close details"
        className="-mr-1 rounded p-1 text-slate-500 hover:bg-slate-200 hover:text-slate-900 dark:hover:bg-slate-800 dark:hover:text-white"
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

function Footnote({ meta }: { meta: SourceMeta }) {
  return (
    <p className="border-t border-slate-200 px-4 py-2 text-center font-mono text-[10px] text-slate-500 dark:border-slate-800">
      Window {formatWindow(meta)} · source updated {formatDateTime(meta.lastUpdated)}
    </p>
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

  return (
    <>
      <PanelHeader
        title={`${pair.originCode} → ${pair.targetCode}`}
        subtitle={`#${pair.rank} of ${pairs.length} ${layer} pairs`}
        color={color}
        onClose={onClose}
      />
      <div className="space-y-3 px-4 py-3 text-sm">
        <p className="text-center">
          <span className="font-semibold">{origin}</span> →{' '}
          <span className="font-semibold">{target}</span>
        </p>
        <p className="text-center">
          <span className="font-mono text-3xl font-bold" style={{ color }}>
            {formatValue(pair.value, meta)}
          </span>
          <span className="block text-xs text-slate-500">{valueCaption(meta, layer)}</span>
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
          {[
            { code: pair.originCode, name: origin },
            { code: pair.targetCode, name: target },
          ]
            .filter((c, i, all) => all.findIndex((x) => x.code === c.code) === i)
            .map((c) => (
              <button
                key={c.code}
                type="button"
                onClick={() => onSelect({ kind: 'country', code: c.code, name: c.name })}
                className="flex-1 truncate rounded-md border border-slate-300 px-2 py-1 text-xs hover:bg-slate-100 dark:border-slate-700 dark:hover:bg-slate-900"
              >
                View {c.name}
              </button>
            ))}
        </div>
      </div>
      <Footnote meta={meta} />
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
  const displayName = locationName(code, name);
  const asTarget =
    targets.status === 'success' ? targets.data.data.find((l) => l.code === code) : undefined;
  const asOrigin =
    origins.status === 'success' ? origins.data.data.find((l) => l.code === code) : undefined;

  const subtitle = asTarget
    ? `#${asTarget.rank} most-targeted · ${layer}`
    : asOrigin
      ? `#${asOrigin.rank} origin · ${layer}`
      : `${layer} · ${LAYER_INFO[layer].short} layer`;

  const incoming = pairs.filter((p) => p.targetCode === code);
  const outgoing = pairs.filter((p) => p.originCode === code);

  return (
    <>
      <PanelHeader title={displayName} subtitle={subtitle} color={color} onClose={onClose} />
      <div className="space-y-3 px-4 py-3 text-xs">
        <dl className="space-y-1.5">
          <RankRow label="As target" state={targets} entry={asTarget} meta={meta} color={color} />
          <RankRow
            label={originRoleLabel(layer)}
            state={origins}
            entry={asOrigin}
            meta={meta}
            color={color}
          />
        </dl>

        <PairList
          title={`Incoming (${incoming.length} of top ${pairs.length} pairs)`}
          pairs={incoming}
          side="origin"
          meta={meta}
          onSelect={onSelect}
        />
        <PairList
          title={`Outgoing (${outgoing.length} of top ${pairs.length} pairs)`}
          pairs={outgoing}
          side="target"
          meta={meta}
          onSelect={onSelect}
        />
        {isSpecialLocation(code) && (
          <p className="rounded bg-slate-100 px-2 py-1.5 text-slate-600 dark:bg-slate-900 dark:text-slate-400">
            Not a country: drawn from a placeholder point in Antarctica.
          </p>
        )}
      </div>
      <Footnote meta={meta} />
    </>
  );
}

function RankRow(props: {
  label: string;
  state: JsonState<LocationsResponse>;
  entry: { rank: number; value: number } | undefined;
  meta: SourceMeta;
  color: string;
}) {
  let content: React.ReactNode;
  if (props.state.status === 'loading' || props.state.status === 'idle') content = 'Loading…';
  else if (props.state.status === 'error') content = 'Unavailable';
  else if (!props.entry) content = 'Not in the top ranking';
  else
    content = (
      <>
        <span className="font-semibold" style={{ color: props.color }}>
          #{props.entry.rank}
        </span>{' '}
        · {formatValue(props.entry.value, props.state.data.meta)}
      </>
    );

  return (
    <div className="flex justify-between gap-2 font-mono">
      <dt className="text-slate-500">{props.label}</dt>
      <dd className="text-right">{content}</dd>
    </div>
  );
}

function PairList(props: {
  title: string;
  pairs: PairObservation[];
  side: 'origin' | 'target';
  meta: SourceMeta;
  onSelect: (selection: Selection) => void;
}) {
  if (props.pairs.length === 0) return null;
  return (
    <section>
      <h3 className="mb-1 font-mono text-[10px] uppercase tracking-widest text-slate-500">
        {props.title}
      </h3>
      <ul className="max-h-40 space-y-0.5 overflow-y-auto pr-1">
        {props.pairs.map((p) => {
          const label =
            props.side === 'origin'
              ? `from ${locationName(p.originCode, p.originName)}`
              : `to ${locationName(p.targetCode, p.targetName)}`;
          return (
            <li key={p.rank}>
              <button
                type="button"
                onClick={() => props.onSelect({ kind: 'pair', pair: p })}
                className="flex w-full justify-between gap-2 rounded px-1 py-0.5 text-left hover:bg-slate-100 dark:hover:bg-slate-900"
              >
                <span className="truncate">
                  {p.originCode === p.targetCode ? 'within the same country' : label}
                </span>
                <span className="font-mono">{formatValue(p.value, props.meta)}</span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
