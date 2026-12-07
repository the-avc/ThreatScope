import { describe, expect, it, vi } from 'vitest';
import { DatasetCache } from '../src/services/cache.js';

function setup() {
  let now = 0;
  const onRefreshError = vi.fn();
  const cache = new DatasetCache(() => now, onRefreshError);
  return { cache, onRefreshError, advance: (ms: number) => (now += ms) };
}

const flush = () => new Promise((r) => setTimeout(r, 0));

describe('DatasetCache', () => {
  it('returns a fresh value without reloading', async () => {
    const { cache, advance } = setup();
    const load = vi.fn().mockResolvedValue('a');
    await cache.get('k', 1000, load);
    advance(999);
    expect(await cache.get('k', 1000, load)).toBe('a');
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('shares one load between concurrent callers (single-flight)', async () => {
    const { cache } = setup();
    let resolve!: (v: string) => void;
    const load = vi.fn(() => new Promise<string>((r) => (resolve = r)));

    const calls = Array.from({ length: 50 }, () => cache.get('k', 1000, load));
    resolve('shared');

    expect(await Promise.all(calls)).toEqual(Array(50).fill('shared'));
    expect(load).toHaveBeenCalledTimes(1);
  });

  it('serves a stale value immediately and refreshes in the background', async () => {
    const { cache, advance } = setup();
    await cache.get('k', 1000, async () => 'old');
    advance(1001);

    const load = vi.fn().mockResolvedValue('new');
    expect(await cache.get('k', 1000, load)).toBe('old');
    await flush();
    expect(load).toHaveBeenCalledTimes(1);
    expect(await cache.get('k', 1000, load)).toBe('new');
  });

  it('keeps the stale value when the background refresh fails', async () => {
    const { cache, advance, onRefreshError } = setup();
    await cache.get('k', 1000, async () => 'old');
    advance(1001);

    const failing = vi.fn().mockRejectedValue(new Error('Cloudflare down'));
    expect(await cache.get('k', 1000, failing)).toBe('old');
    await flush();
    expect(onRefreshError).toHaveBeenCalledWith('k', expect.any(Error));
    expect(await cache.get('k', 1000, failing)).toBe('old');
  });

  it('propagates the error on a cold miss and does not cache it', async () => {
    const { cache } = setup();
    await expect(cache.get('k', 1000, () => Promise.reject(new Error('boom')))).rejects.toThrow(
      'boom',
    );
    expect(await cache.get('k', 1000, async () => 'ok')).toBe('ok');
  });
});
