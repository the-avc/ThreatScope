import type { SourceMeta } from '../types/api';

/** Cloudflare uses a few non-country codes. Show them with honest names. */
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

/** The unit word Radar reports, e.g. "bytes" or "requests". */
export function unitOf(meta: SourceMeta): string {
  return meta.units[0]?.value ?? 'units';
}

/** "6.89%" for percentages; small shares keep two significant digits ("0.00044%"). */
export function formatValue(value: number, meta: SourceMeta): string {
  const n = value >= 0.01 ? value.toFixed(2) : value.toPrecision(2);
  return meta.normalization === 'PERCENTAGE' ? `${n}%` : n;
}

/** Caption under a value, e.g. "of reported L7 attack requests". */
export function valueCaption(meta: SourceMeta, layer: string): string {
  return meta.normalization === 'PERCENTAGE'
    ? `of reported ${layer} attack ${unitOf(meta)}`
    : `${meta.normalization.toLowerCase()} · ${unitOf(meta)}`;
}

// All times are shown in Indian Standard Time (UTC+5:30). The API sends UTC.
const TIME_ZONE = 'Asia/Kolkata';
export const TIME_ZONE_LABEL = 'IST';

const dateTimeFmt = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
  timeZone: TIME_ZONE,
});

/** "8 Dec, 19:00 IST" */
export function formatDateTime(iso: string): string {
  return `${dateTimeFmt.format(new Date(iso))} ${TIME_ZONE_LABEL}`;
}

/** "1 Dec, 14:30 – 8 Dec, 14:30 IST". Times matter: the window doesn't start at midnight IST. */
export function formatWindow(meta: SourceMeta): string {
  return `${dateTimeFmt.format(new Date(meta.dateStart))} – ${formatDateTime(meta.dateEnd)}`;
}

export function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}
