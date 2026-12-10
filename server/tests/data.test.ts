import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parsePairs } from '../src/lib/cloudflare.js';
import { clearMemory, findDataset } from '../src/lib/data.js';
import { runIngestion } from '../src/lib/ingest.js';
import { fixture, snapshotRow } from './helpers.js';

// Fake database and fake Cloudflare refreshes
const findFirst = vi.hoisted(() => vi.fn());
vi.mock('../src/lib/db.js', () => ({ prisma: { datasetSnapshot: { findFirst } } }));
vi.mock('../src/lib/ingest.js', () => ({ runIngestion: vi.fn() }));

const MINUTE = 60_000;
const START = new Date('2026-12-08T10:00:00Z');

// A stored L7 snapshot that we fetched at `fetchedAt`
const stored = (fetchedAt: Date) =>
  snapshotRow(parsePairs(fixture('l7Pairs'), 'L7', fetchedAt.toISOString()));

const ok = { runId: 1, status: 'success', stored: 1, unchanged: 0, failed: 0 };

// Let background promises finish
const settle = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  clearMemory();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(START);
  findFirst.mockReset();
  vi.mocked(runIngestion).mockReset().mockResolvedValue(ok);
});
afterEach(() => vi.useRealTimers());

describe('findDataset (on-demand refresh)', () => {
  it('serves fresh data without calling Cloudflare', async () => {
    findFirst.mockResolvedValue(stored(new Date(START.getTime() - 5 * MINUTE)));

    const result = await findDataset('l7Pairs', '7d');

    expect(result?.data.length).toBeGreaterThan(0);
    expect(result?.data[0]).toMatchObject({ layer: 'L7', rank: 1 });
    expect(runIngestion).not.toHaveBeenCalled();
  });

  it('reads the database only once, then answers from memory', async () => {
    findFirst.mockResolvedValue(stored(START));
    await findDataset('l7Pairs', '7d');
    await findDataset('l7Pairs', '7d');
    expect(findFirst).toHaveBeenCalledTimes(1);
    expect(findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { datasetKey: 'l7Pairs', dateRange: '7d' } }),
    );
  });

  it('refreshes old data and answers with the new data when Cloudflare is quick', async () => {
    const old = stored(new Date(START.getTime() - 20 * MINUTE)); // older than 15 minutes
    findFirst.mockResolvedValueOnce(old).mockResolvedValueOnce(stored(START));

    const result = await findDataset('l7Pairs', '7d');

    expect(runIngestion).toHaveBeenCalledWith([{ key: 'l7Pairs', range: '7d' }], 'on-demand');
    expect(result?.meta.fetchedAt).toBe(START.toISOString());
  });

  it('answers with the stored data when the refresh takes longer than 3 seconds', async () => {
    vi.useFakeTimers({ toFake: ['Date', 'setTimeout'] });
    vi.setSystemTime(START);
    const old = stored(new Date(START.getTime() - 20 * MINUTE));
    findFirst.mockResolvedValue(old);
    vi.mocked(runIngestion).mockReturnValue(new Promise(() => {})); // never finishes

    const pending = findDataset('l7Pairs', '7d');
    await vi.advanceTimersByTimeAsync(3000);
    const result = await pending;

    expect(result?.meta.fetchedAt).toBe(old.fetchedAt.toISOString());
  });

  it('uses a longer freshness limit for long ranges', async () => {
    findFirst.mockResolvedValue(stored(new Date(START.getTime() - 30 * MINUTE)));
    await findDataset('l7Pairs', '90d'); // 30 minutes old is still fresh for 90 days (limit 60)
    expect(runIngestion).not.toHaveBeenCalled();
  });

  it('starts only one refresh when many requests arrive together', async () => {
    findFirst.mockResolvedValue(stored(new Date(START.getTime() - 20 * MINUTE)));
    await findDataset('l7Pairs', '7d');
    await Promise.all([findDataset('l7Pairs', '7d'), findDataset('l7Pairs', '7d'), findDataset('l7Pairs', '7d')]);
    expect(runIngestion).toHaveBeenCalledTimes(1);
  });

  it('keeps serving old data when Cloudflare fails, and waits a minute before retrying', async () => {
    vi.spyOn(console, 'warn').mockImplementation(() => {});
    findFirst.mockResolvedValue(stored(new Date(START.getTime() - 20 * MINUTE)));
    vi.mocked(runIngestion).mockResolvedValue({ ...ok, status: 'failed', stored: 0, failed: 1 });

    await findDataset('l7Pairs', '7d');
    await settle();
    const again = await findDataset('l7Pairs', '7d');
    expect(again?.data.length).toBeGreaterThan(0);
    expect(runIngestion).toHaveBeenCalledTimes(1); // no retry yet

    vi.setSystemTime(START.getTime() + 2 * MINUTE);
    await findDataset('l7Pairs', '7d');
    expect(runIngestion).toHaveBeenCalledTimes(2);
  });

  it('fetches from Cloudflare right away when nothing is stored yet', async () => {
    findFirst.mockResolvedValueOnce(null).mockResolvedValueOnce(stored(START));
    const result = await findDataset('l7Pairs', '7d');
    expect(runIngestion).toHaveBeenCalledTimes(1);
    expect(result?.data.length).toBeGreaterThan(0);
  });
});
