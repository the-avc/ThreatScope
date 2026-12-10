import type { Centroids, Layer, SourceMeta } from "../types";

// Small helpers and shared text used by many components. Nothing here uses React.

// ---------- Who made it (title card, footers, About dialog) ----------

export const AUTHOR = "the-avc";
export const AUTHOR_URL = "https://github.com/the-avc";
export const REPO_URL = "https://github.com/the-avc/ThreatScope";

// A subtle link (credits, sources)
export const creditLink =
  "font-medium text-slate-600 underline-offset-2 hover:text-sky-700 hover:underline focus-visible:outline-2 focus-visible:outline-sky-500 dark:text-slate-300 dark:hover:text-sky-400";

// ---------- Shared Tailwind classes, so panels and buttons look the same everywhere ----------

// A floating card (header, legend, detail panel)
export const panel =
  "rounded-lg border border-slate-300/80 bg-white/90 shadow-sm backdrop-blur-sm dark:border-slate-700/70 dark:bg-slate-950/85";

// The small grey label above a control
export const fieldLabel =
  "text-xs font-medium text-slate-500 dark:text-slate-400";

// An outlined button
export const secondaryButton =
  "rounded-md border border-slate-300 px-3 py-1.5 text-xs font-medium text-slate-700 transition hover:bg-slate-100 hover:text-slate-950 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500 disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white";

// A filled, more important button
export const primaryButton =
  "inline-flex items-center gap-2 rounded-md bg-slate-900 px-3 py-2 text-sm font-medium text-white transition hover:bg-slate-700 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-sky-500 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-200";

// ---------- Layer wording (switch, tooltips, legend, About dialog) ----------

// Both layers, in the order the switch shows them
export const LAYERS: Layer[] = ["L3", "L7"];

// Text about each layer. Use it as LAYER_INFO[layer].title, LAYER_INFO['L7'].summary, ...
export const LAYER_INFO = {
  L3: {
    short: "Network",
    title: "L3 · Network layer",
    summary:
      "Network-layer DDoS: floods of packets (for example UDP, SYN or ICMP floods), measured in bytes.",
    origin:
      "Origin is the country of the Cloudflare data center that received the traffic. Source IPs can be spoofed, so they are not used.",
    target:
      "Target is the billing country of the attacked Cloudflare customer.",
  },
  L7: {
    short: "Application",
    title: "L7 · Application layer",
    summary:
      "Application-layer DDoS: floods of HTTP requests against websites and APIs.",
    origin:
      "Origin is the country the source IPs geolocate to. It is a country-level aggregate, not the identity of an attacker.",
    target:
      "Target is the billing country of the attacked Cloudflare customer.",
  },
};

// One-line meaning of an arc, e.g. "Requests from IPs geolocated to China → targeting customers billed in US"
export function arcMeaning(layer: Layer, origin: string, target: string) {
  if (layer === "L3") {
    return `Ingested at Cloudflare data centers in ${origin} → targeting customers billed in ${target}`;
  }
  return `Requests from IPs geolocated to ${origin} → targeting customers billed in ${target}`;
}

// ---------- Locations ----------

// Cloudflare uses a few codes that aren't countries. We show them with honest names.
const SPECIAL_LOCATIONS: { [code: string]: string } = {
  T1: "Tor network",
  XX: "Unknown location",
};

// The name to show for a location code ("T1" → "Tor network", "US" → the name Cloudflare sent)
export function locationName(code: string, name: string) {
  return SPECIAL_LOCATIONS[code] ?? name;
}

// True for Tor / unknown (they have no place on the map)
export function isSpecialLocation(code: string) {
  return code in SPECIAL_LOCATIONS;
}

// Where to draw a location on the globe, or null if we have no coordinates for it
// (it then shows in the table only).
// Tor and unknown have no geography, so they are drawn from a labelled point in Antarctica;
// `placeholder: true` tells the globe to draw them in grey.
export function resolvePoint(code: string, centroids: Centroids) {
  if (isSpecialLocation(code)) return { lat: -78, lng: 0, placeholder: true };

  const point = centroids[code];
  if (!point) return null;
  return { lat: point.lat, lng: point.lng, placeholder: false };
}

// ---------- Values ----------

// The unit word Radar reports, e.g. "bytes" (L3) or "requests" (L7)
export function unitOf(meta: SourceMeta) {
  return meta.units[0]?.value ?? "units";
}

// 6.8912 → "6.89%". Very small shares keep two significant digits: 0.000441 → "0.00044%"
export function formatValue(value: number, meta: SourceMeta) {
  const text = value >= 0.01 ? value.toFixed(2) : value.toPrecision(2);
  return meta.normalization === "PERCENTAGE" ? `${text}%` : text;
}

// The caption under a value, e.g. "of reported L7 attack requests"
export function valueCaption(meta: SourceMeta, layer: Layer) {
  if (meta.normalization === "PERCENTAGE")
    return `of reported ${layer} attack ${unitOf(meta)}`;
  return `${meta.normalization.toLowerCase()} · ${unitOf(meta)}`;
}

// The globe's hover tooltips are HTML text. Country names go into that HTML, so we escape
// the special characters: a name can then never be read as HTML tags.
export function escapeHtml(text: string) {
  return text
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

// ---------- Times (the API sends UTC; we show IST) ----------

// A reusable date formatter: "8 Dec, 19:00" in India time
const dateTimeFormat = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  hour: "2-digit",
  minute: "2-digit",
  hourCycle: "h23",
  timeZone: "Asia/Kolkata",
});

// "2026-12-08T13:30:00Z" → "8 Dec, 19:00 IST"
export function formatDateTime(isoText: string) {
  return `${dateTimeFormat.format(new Date(isoText))} IST`;
}

// The data window, e.g. "1 Dec, 14:30 – 8 Dec, 14:30 IST".
// (The window doesn't start at midnight IST, so the times matter.)
export function formatWindow(meta: SourceMeta) {
  return `${dateTimeFormat.format(new Date(meta.dateStart))} – ${formatDateTime(meta.dateEnd)}`;
}

// ---------- Freshness ----------
// Same limits as the server (server/src/lib/data.ts): windows up to 14 days count as fresh for
// 15 minutes, longer windows for 60 minutes.

const MINUTE = 60_000;
const DAY = 24 * 60 * MINUTE;

function freshForMs(meta: SourceMeta) {
  const days = (Date.parse(meta.dateEnd) - Date.parse(meta.dateStart)) / DAY;
  return days <= 14 ? 15 * MINUTE : 60 * MINUTE;
}

// Older than its limit: the server is probably fetching newer data right now
export function isStale(meta: SourceMeta, now: number) {
  return now - Date.parse(meta.fetchedAt) > freshForMs(meta);
}

// Older than twice its limit: refreshing has been failing for a while (e.g. Cloudflare is down)
export function isOutOfDate(meta: SourceMeta, now: number) {
  return now - Date.parse(meta.fetchedAt) > 2 * freshForMs(meta);
}
