import {
  AUTHOR,
  AUTHOR_URL,
  LAYER_INFO,
  REPO_URL,
  creditLink,
  panel,
  unitOf,
} from "../lib/utils";
import type { Layer, SourceMeta } from "../types";

// The key at the bottom of the globe page: what the lines, rings and grey colour mean.

interface Props {
  layer: Layer;
  color: string;
  meta: SourceMeta | null; // null while loading
  pairCount: number; // how many pairs the globe is showing
}

export function Legend({ layer, color, meta, pairCount }: Props) {
  return (
    <aside
      aria-label="Legend"
      className={`${panel} pointer-events-auto px-4 py-2 text-xs text-slate-700 dark:text-slate-300`}
    >
      <ul className="flex flex-wrap items-center justify-center gap-x-5 gap-y-1">
        <li className="flex items-center gap-2">
          <span
            className="h-0.5 w-6 rounded"
            style={{ background: color }}
            aria-hidden
          />
          {LAYER_INFO[layer].title}: origin → target
        </li>
        {/* hidden on phones to save space */}
        <li className="hidden sm:block">
          Thicker = bigger share of {meta ? unitOf(meta) : "traffic"} (top{" "}
          {pairCount} pairs)
        </li>
        <li className="flex items-center gap-2">
          <span
            className="inline-block size-3 rounded-full border-2"
            style={{ borderColor: color }}
            aria-hidden
          />
          Ring = target
        </li>
        <li className="hidden items-center gap-2 sm:flex">
          <span className="h-0.5 w-6 rounded bg-slate-400" aria-hidden />
          Grey = Tor / unknown, drawn from Antarctica
        </li>
      </ul>
      <p className="mt-1 text-center text-slate-500 dark:text-slate-400">
        Totals for the selected period, not live traffic.
        <span className="lg:hidden">
          {" "}
          Data: Cloudflare Radar (CC BY-NC 4.0).
        </span>
      </p>
    </aside>
  );
}

// "© 2026 the-avc · Source on GitHub" (bottom-left of the globe page, and the table page footer)
export function CopyrightLine() {
  return (
    <p>
      © {new Date().getFullYear()}{" "}
      <a href={AUTHOR_URL} target="_blank" rel="noreferrer" className={creditLink}>
        {AUTHOR}
      </a>
      {" · "}
      <a href={REPO_URL} target="_blank" rel="noreferrer" className={creditLink}>
        Source on GitHub
      </a>
    </p>
  );
}
