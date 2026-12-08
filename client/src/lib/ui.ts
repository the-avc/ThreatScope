// Shared Tailwind class strings, so panels and buttons look the same everywhere.

/** A floating panel over the globe. */
export const panel =
  'rounded-lg border border-slate-300/80 bg-white/90 shadow-sm backdrop-blur-sm dark:border-slate-700/70 dark:bg-slate-950/85';

/** Small label above a control ("Attack layer", "Date range"). */
export const fieldLabel = 'text-xs font-medium text-slate-500 dark:text-slate-400';

/** Outlined button. */
export const secondaryButton =
  'rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 hover:text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white';

/** Filled button for the main action on a page. */
export const primaryButton =
  'inline-flex items-center gap-2 rounded-md bg-slate-900 px-3 py-2 text-sm font-medium text-white transition hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200';
