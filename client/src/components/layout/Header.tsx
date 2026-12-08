import { useEffect, useState } from 'react';
import { goTo } from '../../hooks/useView';
import { formatDateTime, formatWindow } from '../../lib/format';
import type { DateRange, Layer, SourceMeta } from '../../types/api';
import { LayerSwitch, RangeSelect } from './Controls';

interface Props {
  layer: Layer;
  range: DateRange;
  meta: SourceMeta | null;
  layerColors: Record<Layer, string>;
  animate: boolean;
  rotate: boolean;
  bloom: boolean;
  bloomAvailable: boolean;
  onLayerChange: (layer: Layer) => void;
  onRangeChange: (range: DateRange) => void;
  onToggleAnimate: () => void;
  onToggleRotate: () => void;
  onToggleBloom: () => void;
  onResetView: () => void;
}

const panelClass =
  'rounded-lg border border-slate-300/70 bg-white/85 shadow-sm backdrop-blur dark:border-slate-700/60 dark:bg-slate-950/70';

export function Header(props: Props) {
  const { meta } = props;

  return (
    <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-wrap items-start justify-between gap-3 p-4">
      <div className={`${panelClass} pointer-events-auto px-4 py-3`}>
        <h1 className="font-mono text-lg font-bold tracking-[0.2em] text-slate-900 dark:text-white">
          THREATSCOPE
        </h1>
        <p className="text-xs text-slate-600 dark:text-slate-400">
          Latest reported observation · Cloudflare Radar DDoS data
        </p>
        {meta && <SourceTimes meta={meta} />}
      </div>

      <div
        className={`${panelClass} pointer-events-auto flex w-full max-w-sm flex-col gap-3 p-3 sm:w-auto`}
      >
        <LayerSwitch
          layer={props.layer}
          colors={props.layerColors}
          onChange={props.onLayerChange}
        />
        <RangeSelect range={props.range} onChange={props.onRangeChange} />

        <div className="grid grid-cols-2 gap-1" role="group" aria-label="Globe controls">
          <ToggleButton pressed={props.rotate} onClick={props.onToggleRotate}>
            Rotate
          </ToggleButton>
          <ToggleButton pressed={props.animate} onClick={props.onToggleAnimate}>
            Animation
          </ToggleButton>
          <ToggleButton
            pressed={props.bloomAvailable && props.bloom}
            disabled={!props.bloomAvailable}
            title={
              props.bloomAvailable
                ? 'Glow (bloom) around laser streaks. Turn off if it feels too bright or slow.'
                : 'Glow is only available in dark mode.'
            }
            onClick={props.onToggleBloom}
          >
            Glow
          </ToggleButton>
          <button type="button" onClick={props.onResetView} className={buttonClass(false)}>
            Reset view
          </button>
        </div>
        <button
          type="button"
          onClick={() => goTo('table')}
          className="rounded-md border border-slate-300 px-2 py-1.5 text-xs text-slate-700 transition hover:bg-slate-100 hover:text-slate-950 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-900 dark:hover:text-white"
        >
          View all pairs as a table →
        </button>
      </div>
    </header>
  );
}

export function SourceTimes({ meta }: { meta: SourceMeta }) {
  const now = useMinuteClock();
  const outOfDate = now - Date.parse(meta.fetchedAt) > 2 * freshForMs(meta);

  return (
    <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 font-mono text-[11px] text-slate-600 dark:text-slate-400">
      <dt>Data window</dt>
      <dd className="text-slate-800 dark:text-slate-200">{formatWindow(meta)} (UTC)</dd>
      <dt>Source updated</dt>
      <dd className="text-slate-800 dark:text-slate-200">
        <time dateTime={meta.lastUpdated}>{formatDateTime(meta.lastUpdated)}</time>
      </dd>
      <dt>Fetched</dt>
      <dd className="text-slate-800 dark:text-slate-200">
        <time dateTime={meta.fetchedAt}>{formatDateTime(meta.fetchedAt)}</time>
        {outOfDate && (
          <span
            className="ml-2 rounded bg-amber-500/15 px-1 text-amber-700 dark:text-amber-300"
            title="The data source couldn't be reached recently, so this may not be the newest data."
          >
            out of date
          </span>
        )}
      </dd>
    </dl>
  );
}

/** Same freshness limits as the server: 15 min for windows up to 14 days, 60 min for longer. */
function freshForMs(meta: SourceMeta) {
  const days = (Date.parse(meta.dateEnd) - Date.parse(meta.dateStart)) / 86_400_000;
  return (days <= 14 ? 15 : 60) * 60_000;
}

/** The current time, updated every minute. */
function useMinuteClock() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

function buttonClass(pressed: boolean) {
  return `flex-1 rounded-md border px-2 py-1.5 text-xs transition ${
    pressed
      ? 'border-slate-400 bg-slate-200 text-slate-900 dark:border-slate-500 dark:bg-slate-800 dark:text-white'
      : 'border-slate-300 text-slate-600 hover:text-slate-900 dark:border-slate-700 dark:text-slate-400 dark:hover:text-white'
  }`;
}

function ToggleButton(props: {
  pressed: boolean;
  onClick: () => void;
  children: string;
  disabled?: boolean;
  title?: string;
}) {
  return (
    <button
      type="button"
      aria-pressed={props.pressed}
      disabled={props.disabled}
      title={props.title}
      onClick={props.onClick}
      className={`${buttonClass(props.pressed)} disabled:cursor-not-allowed disabled:opacity-50`}
    >
      {props.children}: {props.pressed ? 'on' : 'off'}
    </button>
  );
}
