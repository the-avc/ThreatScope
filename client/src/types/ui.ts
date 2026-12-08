import type { PairObservation } from './api';

/** What the detail panel is showing. */
export type Selection =
  { kind: 'pair'; pair: PairObservation } | { kind: 'country'; code: string; name: string };
