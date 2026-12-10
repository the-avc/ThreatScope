import {
  LAYER_INFO,
  arcMeaning,
  fieldLabel,
  formatValue,
  isSpecialLocation,
  locationName,
  panel,
  secondaryButton,
  valueCaption,
} from "../lib/utils";
import type {
  Layer,
  LocationsResponse,
  PairObservation,
  Selection,
  SourceMeta,
} from "../types";

// The details card that opens when you click an arc (a pair) or a country.
// Phones show it at the bottom of the screen; larger screens on the left (App.tsx places it).

// The origins/targets rankings, as useJson (lib/hooks.ts) returns them
// (data: null + error: null means it's still loading)
interface LocationsState {
  data: LocationsResponse | null;
  error: string | null;
}

interface DetailPanelProps {
  selection: Selection;
  layer: Layer;
  color: string; // the layer's colour
  pairs: PairObservation[]; // all pairs currently shown
  meta: SourceMeta;
  origins: LocationsState;
  targets: LocationsState;
  onClose: () => void;
  onSelect: (selection: Selection) => void;
}

export function DetailPanel(props: DetailPanelProps) {
  const { selection } = props;

  return (
    // aria-live: screen readers announce the new content when the selection changes
    <aside
      aria-label="Details"
      aria-live="polite"
      className={`${panel} pointer-events-auto flex max-h-full w-full flex-col overflow-hidden text-slate-800 shadow-lg sm:max-w-xs dark:text-slate-200`}
    >
      {selection.kind === "pair" ? (
        <PairDetails
          pair={selection.pair}
          layer={props.layer}
          color={props.color}
          pairCount={props.pairs.length}
          meta={props.meta}
          onClose={props.onClose}
          onSelect={props.onSelect}
        />
      ) : (
        <CountryDetails
          code={selection.code}
          name={selection.name}
          layer={props.layer}
          color={props.color}
          pairs={props.pairs}
          meta={props.meta}
          origins={props.origins}
          targets={props.targets}
          onClose={props.onClose}
          onSelect={props.onSelect}
        />
      )}
    </aside>
  );
}

// Title, coloured subtitle and the × button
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
          <span
            className="size-2 shrink-0 rounded-full"
            style={{ background: props.color }}
          />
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

// ---------- A pair (origin → target) ----------

function PairDetails(props: {
  pair: PairObservation;
  layer: Layer;
  color: string;
  pairCount: number;
  meta: SourceMeta;
  onClose: () => void;
  onSelect: (selection: Selection) => void;
}) {
  const { pair, layer, color, meta } = props;
  const origin = locationName(pair.originCode, pair.originName);
  const target = locationName(pair.targetCode, pair.targetName);
  const hasPlaceholder =
    isSpecialLocation(pair.originCode) || isSpecialLocation(pair.targetCode);

  // "About <country>" buttons: origin and target (just one if both are the same country)
  const countries = [{ code: pair.originCode, name: origin }];
  if (pair.targetCode !== pair.originCode)
    countries.push({ code: pair.targetCode, name: target });

  return (
    <>
      <PanelHeader
        title={`${origin} → ${target}`}
        subtitle={`Rank ${pair.rank} of ${props.pairCount} · ${LAYER_INFO[layer].title}`}
        color={color}
        onClose={props.onClose}
      />
      <div className="space-y-3 overflow-y-auto px-4 py-3 text-sm">
        <p>
          <span
            className="text-3xl font-semibold tabular-nums"
            style={{ color }}
          >
            {formatValue(pair.value, meta)}
          </span>
          <span className="block text-xs text-slate-500 dark:text-slate-400">
            {valueCaption(meta, layer)}
          </span>
        </p>
        <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
          {arcMeaning(layer, origin, target)}.
        </p>
        {hasPlaceholder && (
          <p className="rounded bg-slate-100 px-2 py-1.5 text-xs text-slate-600 dark:bg-slate-900 dark:text-slate-400">
            Tor and unknown locations have no geography. On the globe they are
            drawn from a placeholder point in Antarctica.
          </p>
        )}
        <div className="flex gap-2">
          {countries.map((country) => (
            <button
              key={country.code}
              type="button"
              onClick={() => props.onSelect({ kind: "country", ...country })}
              className={`${secondaryButton} min-w-0 flex-1 truncate`}
            >
              About {country.name}
            </button>
          ))}
        </div>
      </div>
    </>
  );
}

// ---------- A country ----------

function CountryDetails(props: {
  code: string;
  name: string;
  layer: Layer;
  color: string;
  pairs: PairObservation[];
  meta: SourceMeta;
  origins: LocationsState;
  targets: LocationsState;
  onClose: () => void;
  onSelect: (selection: Selection) => void;
}) {
  const { code, layer, color, pairs } = props;
  const name = locationName(code, props.name);
  const incoming = pairs.filter((p) => p.targetCode === code); // attacks ON this country
  const outgoing = pairs.filter((p) => p.originCode === code); // attacks FROM this country

  return (
    <>
      <PanelHeader
        title={name}
        subtitle={LAYER_INFO[layer].title}
        color={color}
        onClose={props.onClose}
      />
      <div className="space-y-4 overflow-y-auto px-4 py-3 text-xs">
        <dl className="space-y-1.5">
          <RankRow
            label="Rank as target"
            state={props.targets}
            code={code}
            color={color}
          />
          <RankRow
            label={
              layer === "L3"
                ? "Rank as data-center location"
                : "Rank as source-IP location"
            }
            state={props.origins}
            code={code}
            color={color}
          />
        </dl>

        <PairList
          title={`Attacks on ${name}`}
          note={`${incoming.length} of the top ${pairs.length} pairs`}
          pairs={incoming}
          show="origin"
          meta={props.meta}
          onSelect={props.onSelect}
        />
        <PairList
          title={`Attacks from ${name}`}
          note={`${outgoing.length} of the top ${pairs.length} pairs`}
          pairs={outgoing}
          show="target"
          meta={props.meta}
          onSelect={props.onSelect}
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

// One line such as "Rank as target   #3 · 4.21%"
function RankRow(props: {
  label: string;
  state: LocationsState;
  code: string;
  color: string;
}) {
  const { data, error } = props.state;

  let content: React.ReactNode = "Loading…";
  if (error) {
    content = "Unavailable";
  } else if (data) {
    const entry = data.data.find((location) => location.code === props.code);
    if (!entry) {
      content = "Not ranked";
    } else {
      content = (
        <>
          <span className="font-semibold" style={{ color: props.color }}>
            #{entry.rank}
          </span>{" "}
          · {formatValue(entry.value, data.meta)}
        </>
      );
    }
  }

  return (
    <div className="flex justify-between gap-2 tabular-nums">
      <dt className="text-slate-500 dark:text-slate-400">{props.label}</dt>
      <dd className="text-right">{content}</dd>
    </div>
  );
}

// A short clickable list of pairs. show = which end to name: "from X" (origin) or "to Y" (target)
function PairList(props: {
  title: string;
  note: string;
  pairs: PairObservation[];
  show: "origin" | "target";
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
        {props.pairs.map((pair) => {
          let label;
          if (pair.originCode === pair.targetCode)
            label = "Within the same country";
          else if (props.show === "origin")
            label = `from ${locationName(pair.originCode, pair.originName)}`;
          else label = `to ${locationName(pair.targetCode, pair.targetName)}`;

          return (
            <li key={pair.rank}>
              <button
                type="button"
                onClick={() => props.onSelect({ kind: "pair", pair })}
                className="flex w-full justify-between gap-2 rounded px-1.5 py-1 text-left hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-sky-500 dark:hover:bg-slate-800"
              >
                <span className="truncate">{label}</span>
                <span className="tabular-nums">
                  {formatValue(pair.value, props.meta)}
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
