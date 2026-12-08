import type { DateRange, Layer } from '../types/api';

/** Date windows offered in the UI (must match the server allow-list). */
export const DATE_RANGES: { value: DateRange; label: string }[] = [
  { value: '1d', label: 'Last 1 day' },
  { value: '7d', label: 'Last 7 days' },
  { value: '14d', label: 'Last 14 days' },
  { value: '30d', label: 'Last 30 days' },
  { value: '60d', label: 'Last 60 days' },
  { value: '90d', label: 'Last 90 days' },
];

/** Plain-language descriptions shown next to the L3 / L7 switch, in tooltips and in the legend. */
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

/** One-line meaning of an arc, using the wording agreed in the plan. */
export function arcMeaning(layer: Layer, origin: string, target: string): string {
  return layer === 'L3'
    ? `Ingested at Cloudflare data centers in ${origin} → targeting customers billed in ${target}`
    : `Requests from IPs geolocated to ${origin} → targeting customers billed in ${target}`;
}

export function originRoleLabel(layer: Layer): string {
  return layer === 'L3' ? 'As ingestion location (origin)' : 'As source-IP location (origin)';
}
