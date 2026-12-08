import { describe, expect, it, vi } from 'vitest';
import { ALL_JOBS, contentHash } from '../src/ingestion/ingest.js';

// ingest.ts creates the database and Cloudflare clients; these tests don't need real ones.
vi.mock('../src/db/prisma.js', () => ({ prisma: {} }));
vi.mock('../src/config.js', () => ({ loadConfig: () => ({ CLOUDFLARE_API_TOKEN: 'test' }) }));

describe('ALL_JOBS', () => {
  it('covers 6 datasets × 6 date ranges', () => {
    expect(ALL_JOBS).toHaveLength(36);
    expect(ALL_JOBS).toContainEqual({ key: 'l7Pairs', range: '7d' });
    expect(ALL_JOBS).toContainEqual({ key: 'l3Targets', range: '90d' });
  });
});

describe('contentHash', () => {
  const meta = {
    dateStart: '2026-11-30T14:00:00Z',
    dateEnd: '2026-12-07T14:00:00Z',
    lastUpdated: '2026-12-07T14:15:00Z',
    normalization: 'PERCENTAGE',
    units: [],
    confidenceInfo: null,
    fetchedAt: '2026-12-08T10:00:00Z',
  };
  const rows = [{ code: 'US', value: 1.5 }];

  it('is the same when only our fetch time differs (so duplicates are skipped)', () => {
    expect(contentHash('7d', meta, rows)).toBe(
      contentHash('7d', { ...meta, fetchedAt: '2026-12-09T00:00:00Z' }, rows),
    );
  });

  it('changes when the rows, lastUpdated, window or range change', () => {
    const base = contentHash('7d', meta, rows);
    expect(contentHash('7d', meta, [{ code: 'US', value: 1.6 }])).not.toBe(base);
    expect(contentHash('7d', { ...meta, lastUpdated: '2026-12-07T15:00:00Z' }, rows)).not.toBe(
      base,
    );
    expect(contentHash('7d', { ...meta, dateEnd: '2026-12-07T15:00:00Z' }, rows)).not.toBe(base);
    expect(contentHash('14d', meta, rows)).not.toBe(base);
  });
});
