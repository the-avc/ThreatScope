import type { Centroids, Layer, SourceMeta } from '../types';

// ---------- Shared Tailwind classes, so panels and buttons look the same everywhere ----------

export const panel =
  'rounded-lg border border-slate-300/80 bg-white/90 shadow-sm backdrop-blur-sm dark:border-slate-700/70 dark:bg-slate-950/85';

export const fieldLabel = 'text-xs font-medium text-slate-500 dark:text-slate-400';

export const secondaryButton =
  'rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 hover:text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white';

export const primaryButton =
  'inline-flex items-center gap-2 rounded-md bg-slate-900 px-3 py-2 text-sm font-medium text-white transition hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200';

// ---------- Layer wording (switch, tooltips, legend, About dialog) ----------

export const LAYER_INFO: Record<
  Layer,
  { short: string; title: string; summary: string; origin: string; target: string }
> = {
  L3: {
    short: 'Network',
    title: 'L3 · Network layer',
    summary:
      'Network-layer DDoS: floods of packets (for example UDP, SYN or ICMP floods), measured in bytes.',
    origin:
      'Origin is the country of the Cloudflare data center that received the traffic. Source IPs can be spoofed, so they are not used.',
    target: 'Target is the billing country of the attacked Cloudflare customer.',
  },
  L7: {
    short: 'Application',
    title: 'L7 · Application layer',
    summary: 'Application-layer DDoS: floods of HTTP requests against websites and APIs.',
    origin:
      'Origin is the country the source IPs geolocate to. It is a country-level aggregate, not the identity of an attacker.',
    target: 'Target is the billing country of the attacked Cloudflare customer.',
  },
};

// One-line meaning of an arc
export function arcMeaning(layer: Layer, origin: string, target: string): string {
  return layer === 'L3'
    ? `Ingested at Cloudflare data centers in ${origin} → targeting customers billed in ${target}`
    : `Requests from IPs geolocated to ${origin} → targeting customers billed in ${target}`;
}

// ---------- Locations ----------

// Cloudflare uses a few non-country codes: show them with honest names
const SPECIAL_LOCATIONS: Record<string, string> = {
  T1: 'Tor network',
  XX: 'Unknown location',
};

export function locationName(code: string, name: string): string {
  return SPECIAL_LOCATIONS[code] ?? name;
}

export function isSpecialLocation(code: string): boolean {
  return code in SPECIAL_LOCATIONS;
}

const warned = new Set<string>();

// Where to draw a location on the globe, or null if we have no coordinates (table only).
// Tor and unknown have no geography, so they are drawn from a labelled point in Antarctica.
export function resolvePoint(code: string, centroids: Centroids) {
  if (isSpecialLocation(code)) return { lat: -78, lng: 0, placeholder: true };
  const c = centroids[code];
  if (c) return { lat: c.lat, lng: c.lng, placeholder: false };
  if (!warned.has(code)) {
    warned.add(code);
    console.warn(`[globe] no centroid for location code "${code}"; shown in the table only`);
  }
  return null;
}

// ---------- Values ----------

// The unit word Radar reports, e.g. "bytes" or "requests"
export function unitOf(meta: SourceMeta): string {
  return meta.units[0]?.value ?? 'units';
}

// "6.89%"; small shares keep two significant digits ("0.00044%")
export function formatValue(value: number, meta: SourceMeta): string {
  const n = value >= 0.01 ? value.toFixed(2) : value.toPrecision(2);
  return meta.normalization === 'PERCENTAGE' ? `${n}%` : n;
}

// Caption under a value, e.g. "of reported L7 attack requests"
export function valueCaption(meta: SourceMeta, layer: string): string {
  return meta.normalization === 'PERCENTAGE'
    ? `of reported ${layer} attack ${unitOf(meta)}`
    : `${meta.normalization.toLowerCase()} · ${unitOf(meta)}`;
}

// For text put inside the globe's HTML tooltips
export function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

// ---------- Times (shown in IST; the API sends UTC) ----------

const dateTimeFmt = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: 'Asia/Kolkata',
});

// "8 Dec, 19:00 IST"
export function formatDateTime(iso: string): string {
  return `${dateTimeFmt.format(new Date(iso))} IST`;
}

// "1 Dec, 14:30 – 8 Dec, 14:30 IST" (the window doesn't start at midnight IST, so times matter)
export function formatWindow(meta: SourceMeta): string {
  return `${dateTimeFmt.format(new Date(meta.dateStart))} – ${formatDateTime(meta.dateEnd)}`;
}

// ---------- Freshness (same limits as the server: 15 min up to 14 days, else 60 min) ----------

function freshForMs(meta: SourceMeta): number {
  const days = (Date.parse(meta.dateEnd) - Date.parse(meta.dateStart)) / 86_400_000;
  return (days <= 14 ? 15 : 60) * 60_000;
}

// Older than its limit: the server is probably fetching newer data right now
export function isStale(meta: SourceMeta, now = Date.now()): boolean {
  return now - Date.parse(meta.fetchedAt) > freshForMs(meta);
}

// Older than twice its limit: refreshing has failed for a while (e.g. Cloudflare is down)
export function isOutOfDate(meta: SourceMeta, now = Date.now()): boolean {
  return now - Date.parse(meta.fetchedAt) > 2 * freshForMs(meta);
}
