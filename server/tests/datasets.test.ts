import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parsePairs } from '../src/cloudflare/parsers.js';
import { getLatestPairs } from '../src/db/queries.js';
import { runIngestion } from '../src/ingestion/ingest.js';
import { clearMemory, getPairs } from '../src/services/datasets.js';
import { fixture } from './helpers.js';

// Fake database reads and fake Cloudflare refreshes.
vi.mock('../src/db/queries.js', () => ({ getLatestPairs: vi.fn(), getLatestLocations: vi.fn() }));
vi.mock('../src/ingestion/ingest.js', () => ({ runIngestion: vi.fn() }));

const MINUTE = 60_000;
const START = new Date('2026-12-08T10:00:00Z');

/** A stored L7 dataset that we fetched at `fetchedAt`. */
const stored = (fetchedAt: Date) => parsePairs(fixture('l7Pairs'), 'L7', fetchedAt.toISOString());

const ok = { runId: 1, status: 'success', stored: 1, unchanged: 0, failed: 0 };

/** Lets background promises finish. */
const settle = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  clearMemory();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(START);
  vi.mocked(getLatestPairs).mockReset();
  vi.mocked(runIngestion).mockReset().mockResolvedValue(ok);
});
afterEach(() => vi.useRealTimers());

describe('getPairs (on-demand refresh)', () => {
  it('serves fresh data without calling Cloudflare', async () => {
    vi.mocked(getLatestPairs).mockResolvedValue(stored(new Date(START.getTime() - 5 * MINUTE)));

    const result = await getPairs('L7', '7d');

    expect(result?.data.length).toBeGreaterThan(0);
    expect(runIngestion).not.toHaveBeenCalled();
  });

  it('reads the database only once, then answers from memory', async () => {
    vi.mocked(getLatestPairs).mockResolvedValue(stored(START));
    await getPairs('L7', '7d');
    await getPairs('L7', '7d');
    expect(getLatestPairs).toHaveBeenCalledTimes(1);
  });

  it('refreshes old data and answers with the new data when Cloudflare is quick', async () => {
    const old = stored(new Date(START.getTime() - 20 * MINUTE)); // older than 15 minutes
    vi.mocked(getLatestPairs).mockResolvedValueOnce(old).mockResolvedValueOnce(stored(START));

    const result = await getPairs('L7', '7d');

    expect(runIngestion).toHaveBeenCalledWith([{ key: 'l7Pairs', range: '7d' }], 'on-demand');
    expect(result?.meta.fetchedAt).toBe(START.toISOString());
  });

  it('answers with the stored data when the refresh takes longer than 3 seconds', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout'] });
    vi.setSystemTime(START);
    const old = stored(new Date(START.getTime() - 20 * MINUTE));
    vi.mocked(getLatestPairs).mockResolvedValue(old);
    vi.mocked(runIngestion).mockReturnValue(new Promise(() => {})); // never finishes

    const pending = getPairs('L7', '7d');
    await vi.advanceTimersByTimeAsync(3000);
    const result = await pending;

    expect(result?.meta.fetchedAt).toBe(old.meta.fetchedAt);
  });

  it('uses a longer freshness limit for long ranges', async () => {
    vi.mocked(getLatestPairs).mockResolvedValue(stored(new Date(START.getTime() - 30 * MINUTE)));
    await getPairs('L7', '90d'); // 30 minutes old is still fresh for 90 days (limit 60)
    expect(runIngestion).not.toHaveBeenCalled();
  });

  it('starts only one refresh when many requests arrive together', async () => {
    vi.mocked(getLatestPairs).mockResolvedValue(stored(new Date(START.getTime() - 20 * MINUTE)));
    await getPairs('L7', '7d');
    await Promise.all([getPairs('L7', '7d'), getPairs('L7', '7d'), getPairs('L7', '7d')]);
    expect(runIngestion).toHaveBeenCalledTimes(1);
  });

  it('keeps serving old data when Cloudflare fails, and waits a minute before retrying', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    const old = stored(new Date(START.getTime() - 20 * MINUTE));
    vi.mocked(getLatestPairs).mockResolvedValue(old);
    vi.mocked(runIngestion).mockResolvedValue({ ...ok, status: 'failed', stored: 0, failed: 1 });

    await getPairs('L7', '7d');
    await settle();
    const again = await getPairs('L7', '7d');
    expect(again?.data.length).toBeGreaterThan(0);
    expect(runIngestion).toHaveBeenCalledTimes(1); // no retry yet

    vi.setSystemTime(START.getTime() + 2 * MINUTE);
    await getPairs('L7', '7d');
    expect(runIngestion).toHaveBeenCalledTimes(2);
  });

  it('fetches from Cloudflare right away when nothing is stored yet', async () => {
    vi.mocked(getLatestPairs).mockResolvedValueOnce(null).mockResolvedValueOnce(stored(START));
    const result = await getPairs('L7', '7d');
    expect(runIngestion).toHaveBeenCalledTimes(1);
    expect(result?.data.length).toBeGreaterThan(0);
  });
});
