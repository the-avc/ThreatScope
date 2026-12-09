import { useEffect, useState } from 'react';
import { useStoredFlag } from '../lib/hooks';
import type { Theme } from '../lib/theme';
import {
  LAYER_INFO,
  fieldLabel,
  formatDateTime,
  formatWindow,
  isOutOfDate,
  isStale,
  panel,
  secondaryButton,
} from '../lib/utils';
import type { DateRange, Layer, SourceMeta } from '../types';
import { AboutData } from './AboutData';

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
  speed: number;
  onSpeedChange: (speed: number) => void;
  onToggleRotate: () => void;
  onToggleBloom: () => void;
  onResetView: () => void;
  dataChecking: boolean;
  onRefreshData: () => void;
}

export function Header(props: Props) {
  const { meta } = props;
  // On phones the controls fold away behind a button, so the globe stays visible.
  const [controlsOpen, setControlsOpen] = useState(false);
  // Rotate / Animate / Glow / Speed: folded away by default, remembered in this browser.
  const [settingsOpen, setSettingsOpen] = useStoredFlag('threatscope:settings-open', false);

  return (
    <header className="pointer-events-none absolute inset-x-0 top-0 z-20 flex flex-col gap-2 p-3 sm:flex-row sm:items-start sm:justify-between sm:p-4">
      <div className={`${panel} pointer-events-auto px-4 py-3 sm:max-w-sm`}>
        <div className="flex items-start justify-between gap-3">
          <div>
            <h1 className="text-base font-semibold tracking-tight text-slate-900 dark:text-white">
              ThreatScope
            </h1>
            <p className="text-xs text-slate-600 dark:text-slate-400">
              Where DDoS attacks come from and go to, by country
            </p>
          </div>
          <div className="flex shrink-0 items-center gap-1.5">
            <AboutData />
            <button
              type="button"
              onClick={() => setControlsOpen((o) => !o)}
              aria-expanded={controlsOpen}
              aria-controls="globe-controls"
              className={`${secondaryButton} sm:hidden`}
            >
              {controlsOpen ? 'Close' : 'Controls'}
            </button>
          </div>
        </div>
        {meta && (
          <SourceTimes meta={meta} checking={props.dataChecking} onRefresh={props.onRefreshData} />
        )}
      </div>

      <div
        id="globe-controls"
        className={`${panel} pointer-events-auto w-full flex-col gap-4 p-3 sm:flex sm:w-72 ${
          controlsOpen ? 'flex' : 'hidden'
        }`}
      >
        <LayerSwitch
          layer={props.layer}
          colors={props.layerColors}
          onChange={props.onLayerChange}
        />
        <RangeSelect range={props.range} onChange={props.onRangeChange} />

        {/* The two main actions stay visible. */}
        <div className="grid grid-cols-2 gap-1.5">
          <button type="button" onClick={props.onResetView} className={secondaryButton}>
            Reset view
          </button>
          <a
            href="#/table"
            className={`${secondaryButton} flex items-center justify-center gap-1.5`}
          >
            <TableIcon />
            Table view
          </a>
        </div>

        {/* Display settings fold away to save space. */}
        <div className="border-t border-slate-200 pt-2 dark:border-slate-800">
          <button
            type="button"
            onClick={() => setSettingsOpen((o) => !o)}
            aria-expanded={settingsOpen}
            aria-controls="display-settings"
            className="flex w-full items-center justify-between rounded px-1 py-1 text-xs font-medium text-slate-600 hover:text-slate-900 focus-visible:outline-2 focus-visible:outline-sky-500 dark:text-slate-400 dark:hover:text-white"
          >
            Display settings
            <svg
              viewBox="0 0 24 24"
              className={`size-4 transition-transform ${settingsOpen ? 'rotate-180' : ''}`}
              fill="none"
              stroke="currentColor"
              strokeWidth="2"
              aria-hidden
            >
              <path d="m6 9 6 6 6-6" />
            </svg>
          </button>

          {settingsOpen && (
            <div id="display-settings" className="mt-2 flex flex-col gap-3">
              <div className="flex flex-col" role="group" aria-label="Display settings">
                <Switch label="Rotate" on={props.rotate} onClick={props.onToggleRotate} />
                <Switch label="Animate" on={props.animate} onClick={props.onToggleAnimate} />
                <Switch
                  label="Glow"
                  on={props.bloomAvailable && props.bloom}
                  disabled={!props.bloomAvailable}
                  title={
                    props.bloomAvailable
                      ? 'Soft glow around the laser streaks. Turn off if it feels too bright or slow.'
                      : 'Glow is only available in the dark theme.'
                  }
                  onClick={props.onToggleBloom}
                />
              </div>
              <label className="flex items-center gap-3 px-1">
                <span className="text-xs text-slate-700 dark:text-slate-300">Speed</span>
                <input
                  type="range"
                  min={0.25}
                  max={2}
                  step={0.25}
                  value={props.speed}
                  disabled={!props.animate}
                  onChange={(e) => props.onSpeedChange(Number(e.target.value))}
                  aria-valuetext={`${props.speed} times normal speed`}
                  title={
                    props.animate
                      ? 'How fast the laser streaks and rings move'
                      : 'Turn on Animate first'
                  }
                  className="h-1.5 flex-1 accent-slate-700 disabled:cursor-not-allowed disabled:opacity-40 dark:accent-slate-300"
                />
                <span className="w-9 text-right text-xs tabular-nums text-slate-700 dark:text-slate-300">
                  {props.speed}×
                </span>
              </label>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}

// Data window, source update time and our fetch time.
// Old data shows "updating…" while the page is still waiting for the server to fetch newer
// data, and "out of date" with a Refresh button once it has stopped waiting.
export function SourceTimes({
  meta,
  checking,
  onRefresh,
}: {
  meta: SourceMeta;
  checking: boolean;
  onRefresh: () => void;
}) {
  const now = useMinuteClock();
  const updating = checking && isStale(meta, now);
  const outOfDate = !checking && isOutOfDate(meta, now);

  return (
    <dl className="mt-2 grid grid-cols-[auto_1fr] gap-x-3 gap-y-0.5 text-xs tabular-nums text-slate-500 dark:text-slate-400">
      <dt>Data window</dt>
      <dd className="text-slate-800 dark:text-slate-200">{formatWindow(meta)}</dd>
      <dt>Source updated</dt>
      <dd className="text-slate-800 dark:text-slate-200">
        <time dateTime={meta.lastUpdated}>{formatDateTime(meta.lastUpdated)}</time>
      </dd>
      <dt>Fetched</dt>
      <dd className="text-slate-800 dark:text-slate-200">
        <time dateTime={meta.fetchedAt}>{formatDateTime(meta.fetchedAt)}</time>
        {updating && (
          <span role="status" className="ml-2 text-slate-500 dark:text-slate-400">
            updating…
          </span>
        )}
        {outOfDate && (
          <>
            <span
              className="ml-2 rounded bg-amber-500/15 px-1.5 py-px text-amber-700 dark:text-amber-300"
              title="Newer data couldn't be fetched from the source recently."
            >
              out of date
            </span>
            <button
              type="button"
              onClick={onRefresh}
              className="ml-2 font-medium text-sky-700 underline-offset-2 hover:underline focus-visible:outline-2 focus-visible:outline-sky-500 dark:text-sky-400"
            >
              Refresh
            </button>
          </>
        )}
      </dd>
    </dl>
  );
}

// An on/off setting that looks like a switch.
function Switch(props: {
  label: string;
  on: boolean;
  onClick: () => void;
  disabled?: boolean;
  title?: string;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={props.on}
      disabled={props.disabled}
      title={props.title}
      onClick={props.onClick}
      className="flex items-center justify-between gap-2 rounded px-1 py-1.5 text-xs text-slate-700 hover:bg-slate-100 focus-visible:outline-2 focus-visible:outline-sky-500 disabled:cursor-not-allowed disabled:opacity-50 dark:text-slate-300 dark:hover:bg-slate-800"
    >
      {props.label}
      <span
        aria-hidden
        className={`relative h-4 w-7 shrink-0 rounded-full transition-colors ${
          props.on ? 'bg-slate-800 dark:bg-slate-200' : 'bg-slate-300 dark:bg-slate-700'
        }`}
      >
        <span
          className={`absolute top-0.5 size-3 rounded-full bg-white shadow transition-all dark:bg-slate-900 ${
            props.on ? 'left-3.5' : 'left-0.5'
          }`}
        />
      </span>
    </button>
  );
}

function TableIcon() {
  return (
    <svg
      viewBox="0 0 24 24"
      className="size-4"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      aria-hidden
    >
      <rect x="3" y="4" width="18" height="16" rx="2" />
      <path d="M3 10h18M3 15h18M9 10v10" />
    </svg>
  );
}

// The current time, updated every minute.
function useMinuteClock() {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(timer);
  }, []);
  return now;
}

// ---------- Controls, also used on the table page ----------

// L3 / L7 switch with a one-line explanation of the selected layer.
export function LayerSwitch(props: {
  layer: Layer;
  colors: Record<Layer, string>;
  onChange: (layer: Layer) => void;
  // Compact version for toolbars: no visible label or explanation.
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

const DATE_RANGES: { value: DateRange; label: string }[] = [
  { value: '1d', label: 'Last 1 day' },
  { value: '7d', label: 'Last 7 days' },
  { value: '14d', label: 'Last 14 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: '60d', label: 'Last 60 days' },
  { value: '90d', label: 'Last 90 days' },
];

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

export function ThemeToggle({ theme, onToggle }: { theme: Theme; onToggle: () => void }) {
  const next = theme === 'dark' ? 'light' : 'dark';
  return (
    <button
      type="button"
      onClick={onToggle}
      aria-label={`Switch to ${next} theme`}
      title={`Switch to ${next} theme`}
      className={`${panel} pointer-events-auto flex size-11 shrink-0 items-center justify-center rounded-full! text-slate-700 transition hover:text-slate-950 focus-visible:outline-2 focus-visible:outline-sky-500 dark:text-slate-300 dark:hover:text-white`}
    >
      {theme === 'dark' ? (
        // Sun
        <svg
          viewBox="0 0 24 24"
          className="size-5"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden
        >
          <circle cx="12" cy="12" r="4" />
          <path d="M12 2v2M12 20v2M4.9 4.9l1.4 1.4M17.7 17.7l1.4 1.4M2 12h2M20 12h2M4.9 19.1l1.4-1.4M17.7 6.3l1.4-1.4" />
        </svg>
      ) : (
        // Moon
        <svg
          viewBox="0 0 24 24"
          className="size-5"
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          aria-hidden
        >
          <path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z" />
        </svg>
      )}
    </button>
  );
}
