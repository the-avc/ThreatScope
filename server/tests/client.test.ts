import { describe, expect, it, vi } from 'vitest';
import { RadarError, createRadarClient, retryAfterMs } from '../src/cloudflare/client.js';

const TOKEN = 'test-token-123';
const ok = (body: unknown = { success: true, result: {} }) =>
  new Response(JSON.stringify(body), { status: 200 });
const status = (code: number, headers: Record<string, string> = {}, body: unknown = {}) =>
  new Response(JSON.stringify(body), { status: code, headers });

function setup(...responses: (Response | Error)[]) {
  const fetchImpl = vi.fn<typeof fetch>();
  for (const r of responses) {
    if (r instanceof Error) fetchImpl.mockRejectedValueOnce(r);
    else fetchImpl.mockResolvedValueOnce(r);
  }
  const sleep = vi.fn((_ms: number) => Promise.resolve());
  const radarGet = createRadarClient({ token: TOKEN, fetchImpl, sleep });
  return { radarGet, fetchImpl, sleep };
}

describe('radarGet', () => {
  it('sends the token as a Bearer header and builds the URL with params', async () => {
    const { radarGet, fetchImpl } = setup(ok({ success: true, result: { top_0: [] } }));

    await expect(radarGet('/radar/x', { dateRange: '7d', limit: '200' })).resolves.toEqual({
      success: true,
      result: { top_0: [] },
    });

    const [url, init] = fetchImpl.mock.calls[0]!;
    expect(url).toBe('https://api.cloudflare.com/client/v4/radar/x?dateRange=7d&limit=200');
    expect(String(url)).not.toContain(TOKEN);
    expect((init?.headers as Record<string, string>).Authorization).toBe(`Bearer ${TOKEN}`);
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it('retries 5xx responses, then succeeds', async () => {
    const { radarGet, fetchImpl, sleep } = setup(status(500), status(503), ok());
    await radarGet('/radar/x', {});
    expect(fetchImpl).toHaveBeenCalledTimes(3);
    expect(sleep).toHaveBeenCalledTimes(2);
  });

  it('retries network errors and timeouts', async () => {
    const timeout = new DOMException('The operation timed out.', 'TimeoutError');
    const { radarGet, fetchImpl } = setup(new TypeError('fetch failed'), timeout, ok());
    await radarGet('/radar/x', {});
    expect(fetchImpl).toHaveBeenCalledTimes(3);
  });

  it('gives up after 3 retries (4 attempts)', async () => {
    const { radarGet, fetchImpl } = setup(status(502), status(502), status(502), status(502));
    await expect(radarGet('/radar/x', {})).rejects.toMatchObject({
      name: 'RadarError',
      status: 502,
    });
    expect(fetchImpl).toHaveBeenCalledTimes(4);
  });

  it('waits for Retry-After on 429', async () => {
    const { radarGet, sleep } = setup(status(429, { 'Retry-After': '7' }), ok());
    await radarGet('/radar/x', {});
    expect(sleep).toHaveBeenCalledWith(7000);
  });

  it('fails immediately on other 4xx, including Radar error details', async () => {
    const body = { success: false, errors: [{ code: 2001, message: 'Bad dateRange' }] };
    const { radarGet, fetchImpl } = setup(status(400, {}, body));
    const err = await radarGet('/radar/x', {}).catch((e: unknown) => e);

    expect(err).toBeInstanceOf(RadarError);
    expect((err as RadarError).message).toContain('[2001] Bad dateRange');
    expect((err as RadarError).message).not.toContain(TOKEN);
    expect(fetchImpl).toHaveBeenCalledTimes(1);
  });

  it('treats a 200 with success=false as an error', async () => {
    const { radarGet } = setup(ok({ success: false, errors: [{ code: 1, message: 'nope' }] }));
    await expect(radarGet('/radar/x', {})).rejects.toThrow(/success=false.*nope/);
  });

  it('backoff delays stay within the cap', async () => {
    const { radarGet, sleep } = setup(status(500), status(500), status(500), ok());
    await radarGet('/radar/x', {});
    for (const [ms] of sleep.mock.calls) {
      expect(ms).toBeGreaterThanOrEqual(0);
      expect(ms).toBeLessThanOrEqual(8000);
    }
  });
});

describe('retryAfterMs', () => {
  it('parses seconds and HTTP dates, and caps at 60s', () => {
    const now = Date.parse('2026-12-07T12:00:00Z');
    expect(retryAfterMs('3', now)).toBe(3000);
    expect(retryAfterMs('Mon, 07 Dec 2026 12:00:10 GMT', now)).toBe(10_000);
    expect(retryAfterMs('3600', now)).toBe(60_000);
    expect(retryAfterMs(null, now)).toBeUndefined();
    expect(retryAfterMs('soon', now)).toBeUndefined();
  });
});
