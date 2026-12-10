import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { parseLocations, parsePairs, radarGet } from '../src/lib/cloudflare.js';
import { fixture } from './helpers.js';

const TOKEN = 'test-token-123';
const FETCHED_AT = '2026-12-07T15:00:00.000Z';

const ok = (body: unknown = { success: true, result: {} }) =>
  new Response(JSON.stringify(body), { status: 200 });
const status = (code: number, headers: Record<string, string> = {}, body: unknown = {}) =>
  new Response(JSON.stringify(body), { status: code, headers });

// Replace the global fetch with fake answers, one per call
function fakeFetch(...answers: (Response | Error)[]) {
  const fetchMock = vi.fn<typeof fetch>();
  for (const answer of answers) {
    if (answer instanceof Error) fetchMock.mockRejectedValueOnce(answer);
    else fetchMock.mockResolvedValueOnce(answer);
  }
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

// Run radarGet with fake timers, so retry waits finish instantly
async function callRadar() {
  const result = radarGet('/radar/x', '7d').then(
    (value) => ({ value, error: undefined }),
    (error: Error) => ({ value: undefined, error }),
  );
  await vi.runAllTimersAsync();
  return result;
}

// The wait times radarGet asked for between attempts
const waits = () => vi.mocked(setTimeout).mock.calls.map((call) => call[1]);

describe('radarGet', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.spyOn(globalThis, 'setTimeout');
    vi.stubEnv('CLOUDFLARE_API_TOKEN', TOKEN);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
    vi.unstubAllEnvs();
    vi.restoreAllMocks();
  });

  it('sends the token as a Bearer header and builds the URL', async () => {
    const fetchMock = fakeFetch(ok({ success: true, result: { top_0: [] } }));

    const { value } = await callRadar();
    expect(value).toEqual({ success: true, result: { top_0: [] } });

    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe(
      'https://api.cloudflare.com/client/v4/radar/x?format=json&dateRange=7d&limit=200',
    );
    expect(String(url)).not.toContain(TOKEN);
    expect((init?.headers as Record<string, string>).Authorization).toBe(`Bearer ${TOKEN}`);
    expect(init?.signal).toBeInstanceOf(AbortSignal);
  });

  it('retries 5xx answers, then succeeds', async () => {
    const fetchMock = fakeFetch(status(500), status(503), ok());
    const { error } = await callRadar();
    expect(error).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(waits()).toHaveLength(2);
  });

  it('retries network errors and timeouts', async () => {
    const timeout = new DOMException('The operation timed out.', 'TimeoutError');
    const fetchMock = fakeFetch(new TypeError('fetch failed'), timeout, ok());
    const { error } = await callRadar();
    expect(error).toBeUndefined();
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('gives up after 3 retries (4 attempts)', async () => {
    const fetchMock = fakeFetch(status(502), status(502), status(502), status(502));
    const { error } = await callRadar();
    expect(error?.message).toContain('Cloudflare HTTP 502');
    expect(fetchMock).toHaveBeenCalledTimes(4);
  });

  it('waits for Retry-After (seconds) on 429', async () => {
    fakeFetch(status(429, { 'Retry-After': '7' }), ok());
    await callRadar();
    expect(waits()).toEqual([7000]);
  });

  it('caps Retry-After at 60 s, and uses its own back-off when the header is not seconds', async () => {
    fakeFetch(
      status(429, { 'Retry-After': '3600' }),
      status(429, { 'Retry-After': 'Mon, 07 Dec 2026 12:00:10 GMT' }),
      ok(),
    );
    await callRadar();
    expect(waits()[0]).toBe(60_000);
    expect(waits()[1]).toBeLessThanOrEqual(1000); // back-off for the 2nd retry: up to 1 s
  });

  it('fails at once on other 4xx, with Radar error details and no token', async () => {
    const body = { success: false, errors: [{ code: 2001, message: 'Bad dateRange' }] };
    const fetchMock = fakeFetch(status(400, {}, body));
    const { error } = await callRadar();
    expect(error?.message).toContain('[2001] Bad dateRange');
    expect(error?.message).not.toContain(TOKEN);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('treats a 200 with success=false as an error', async () => {
    fakeFetch(ok({ success: false, errors: [{ code: 1, message: 'nope' }] }));
    const { error } = await callRadar();
    expect(error?.message).toMatch(/success=false.*nope/);
  });

  it('keeps retry waits between 0 and 8 seconds', async () => {
    fakeFetch(status(500), status(500), status(500), ok());
    await callRadar();
    for (const ms of waits()) {
      expect(ms).toBeGreaterThanOrEqual(0);
      expect(ms).toBeLessThanOrEqual(8000);
    }
  });
});

describe('parsePairs', () => {
  it('parses the real L3 pairs response and takes rank from the order', () => {
    const { meta, data } = parsePairs(fixture('l3Pairs'), 'L3', FETCHED_AT);

    expect(data).toHaveLength(25);
    expect(data[0]).toEqual({
      layer: 'L3',
      originCode: 'US',
      originName: 'United States',
      targetCode: 'US',
      targetName: 'United States',
      value: 6.891587,
      rank: 1,
    });
    expect(data.map((p) => p.rank)).toEqual(Array.from({ length: 25 }, (_, i) => i + 1));
    expect(meta).toEqual({
      dateStart: '2026-11-30T14:00:00Z',
      dateEnd: '2026-12-07T14:00:00Z',
      lastUpdated: '2026-12-07T13:15:00Z',
      normalization: 'PERCENTAGE',
      units: [{ name: '*', value: 'bytes' }],
      confidenceInfo: null,
      fetchedAt: FETCHED_AT,
    });
  });

  it('parses the real L7 pairs response with request units', () => {
    const { meta, data } = parsePairs(fixture('l7Pairs'), 'L7', FETCHED_AT);
    expect(data).toHaveLength(25);
    expect(data.every((p) => p.layer === 'L7' && Number.isFinite(p.value))).toBe(true);
    expect(meta.units).toEqual([{ name: '*', value: 'requests' }]);
  });

  it('rejects the malformed fixture (non-numeric value, missing field)', () => {
    expect(() => parsePairs(fixture('l7Pairs.malformed'), 'L7', FETCHED_AT)).toThrow(
      /Unexpected Radar response.*top_0\.1\.value.*top_0\.2\.targetCountryAlpha2/,
    );
  });

  it.each(['NaN', 'Infinity', '', '  '])('rejects value %j', (value) => {
    const raw = fixture('l3Pairs');
    raw.result.top_0[0].value = value;
    expect(() => parsePairs(raw, 'L3', FETCHED_AT)).toThrow(/Unexpected Radar response/);
  });

  it('rejects a numeric (non-text) value', () => {
    const raw = fixture('l3Pairs');
    raw.result.top_0[0].value = 4.2;
    expect(() => parsePairs(raw, 'L3', FETCHED_AT)).toThrow(/Unexpected Radar response/);
  });

  it('rejects a response without a date window', () => {
    const raw = fixture('l3Pairs');
    raw.result.meta.dateRange = [];
    expect(() => parsePairs(raw, 'L3', FETCHED_AT)).toThrow(/dateRange/);
  });

  it('rejects a failure envelope', () => {
    const raw = { success: false, errors: [{ code: 2001, message: 'x' }], result: {} };
    expect(() => parsePairs(raw, 'L3', FETCHED_AT)).toThrow(/Unexpected Radar response/);
  });

  it('returns an empty list (not invented data) when Radar has no rows', () => {
    const raw = fixture('l7Pairs');
    raw.result.top_0 = [];
    expect(parsePairs(raw, 'L7', FETCHED_AT).data).toEqual([]);
  });

  it('keeps Cloudflare special codes such as T1 (Tor), as seen in real L7 data', () => {
    const raw = fixture('l7Pairs');
    Object.assign(raw.result.top_0[0], { originCountryAlpha2: 'T1', originCountryName: 'T1' });
    expect(parsePairs(raw, 'L7', FETCHED_AT).data[0]).toMatchObject({
      originCode: 'T1',
      originName: 'T1',
    });
  });

  it.each(['us', 'USA', 'U', 'U-'])('rejects location code %j', (code) => {
    const raw = fixture('l7Pairs');
    raw.result.top_0[0].originCountryAlpha2 = code;
    expect(() => parsePairs(raw, 'L7', FETCHED_AT)).toThrow(/Unexpected Radar response/);
  });

  it('accepts a non-null confidenceInfo', () => {
    const raw = fixture('l7Pairs');
    raw.result.meta.confidenceInfo = { level: 5, annotations: [] };
    expect(parsePairs(raw, 'L7', FETCHED_AT).meta.confidenceInfo).toEqual({
      level: 5,
      annotations: [],
    });
  });
});

describe('parseLocations', () => {
  it.each([
    ['l3Origins', 'L3', 'origin'],
    ['l3Targets', 'L3', 'target'],
    ['l7Origins', 'L7', 'origin'],
    ['l7Targets', 'L7', 'target'],
  ] as const)('parses %s and keeps the API rank', (name, layer, role) => {
    const { data, meta } = parseLocations(fixture(name), layer, role, FETCHED_AT);
    expect(data).toHaveLength(25);
    expect(data[0]).toMatchObject({ layer, role, rank: 1 });
    expect(data[0]!.code).toMatch(/^[A-Z]{2}$/);
    expect(data.map((l) => l.rank)).toEqual(Array.from({ length: 25 }, (_, i) => i + 1));
    expect(meta.units[0]!.value).toBe(layer === 'L3' ? 'bytes' : 'requests');
  });

  it('maps target fields for the target role', () => {
    const { data } = parseLocations(fixture('l7Targets'), 'L7', 'target', FETCHED_AT);
    expect(data[0]).toMatchObject({ code: 'US', name: 'United States', value: 55.943416 });
  });

  it('rejects an origin response read as targets', () => {
    expect(() => parseLocations(fixture('l3Origins'), 'L3', 'target', FETCHED_AT)).toThrow(
      /Unexpected Radar response/,
    );
  });
});
