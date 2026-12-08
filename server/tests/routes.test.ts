import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { parseLocations, parsePairs } from '../src/cloudflare/parsers.js';
import { getLatestLocations, getLatestPairs, getStatus } from '../src/db/queries.js';
import { runIngestion } from '../src/ingestion/ingest.js';
import { clearMemory } from '../src/services/datasets.js';
import type { Layer, LocationRole } from '../src/types/models.js';
import { fixture } from './helpers.js';

// Replace the database queries with fakes, so the tests don't need a database.
vi.mock('../src/db/queries.js', () => ({
  getLatestPairs: vi.fn(),
  getLatestLocations: vi.fn(),
  getStatus: vi.fn(),
}));
// ...and Cloudflare refreshes (tested in datasets.test.ts).
vi.mock('../src/ingestion/ingest.js', () => ({ runIngestion: vi.fn() }));

const CLIENT_ORIGIN = 'http://localhost:5173';
// Fresh data (fetched just now), so requests don't start a Cloudflare refresh.
const FETCHED_AT = new Date().toISOString();
const app = createApp(CLIENT_ORIGIN);

/** By default the "database" answers with the saved real Cloudflare responses. */
beforeEach(() => {
  clearMemory();
  vi.mocked(runIngestion).mockResolvedValue({
    runId: 1,
    status: 'success',
    stored: 0,
    unchanged: 1,
    failed: 0,
  });
  vi.mocked(getLatestPairs).mockImplementation(async (layer: Layer) =>
    parsePairs(fixture(layer === 'L3' ? 'l3Pairs' : 'l7Pairs'), layer, FETCHED_AT),
  );
  vi.mocked(getLatestLocations).mockImplementation(async (layer: Layer, role: LocationRole) => {
    const name = `${layer.toLowerCase()}${role === 'origin' ? 'Origins' : 'Targets'}`;
    return parseLocations(fixture(name), layer, role, FETCHED_AT);
  });
});

describe('GET /api/health', () => {
  it('returns ok', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });
});

describe('GET /api/pairs', () => {
  it('returns the stored pairs with meta for L7', async () => {
    const res = await request(app).get('/api/pairs?layer=L7');

    expect(res.status).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBe(CLIENT_ORIGIN);
    expect(res.headers['cache-control']).toBe('public, max-age=60');
    expect(res.body.meta).toMatchObject({
      dateStart: '2026-11-30T14:00:00Z',
      normalization: 'PERCENTAGE',
      units: [{ name: '*', value: 'requests' }],
      fetchedAt: FETCHED_AT,
    });
    expect(res.body.data[0]).toMatchObject({ layer: 'L7', originCode: 'US', rank: 1 });
    expect(typeof res.body.data[0].value).toBe('number');
    expect(getLatestPairs).toHaveBeenCalledWith('L7', '7d'); // default range
  });

  it('slices to the requested limit', async () => {
    const res = await request(app).get('/api/pairs?layer=L3&limit=5');
    expect(res.body.data.map((p: { rank: number }) => p.rank)).toEqual([1, 2, 3, 4, 5]);
  });

  it('trims a limit above 200 instead of rejecting it', async () => {
    const res = await request(app).get('/api/pairs?layer=L3&limit=5000');
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(25); // all the fixture has
  });

  it('reads the chosen range', async () => {
    await request(app).get('/api/pairs?layer=L3&range=90d');
    expect(getLatestPairs).toHaveBeenCalledWith('L3', '90d');
  });

  it.each([
    ['missing layer', ''],
    ['unknown layer', 'layer=L4'],
    ['lowercase layer', 'layer=l7'],
    ['bad range', 'layer=L7&range=365d'],
    ['zero limit', 'layer=L7&limit=0'],
    ['non-numeric limit', 'layer=L7&limit=abc'],
  ])('rejects %s with 400', async (_label, qs) => {
    vi.mocked(getLatestPairs).mockClear();
    const res = await request(app).get(`/api/pairs?${qs}`);
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Invalid query');
    expect(getLatestPairs).not.toHaveBeenCalled();
  });

  it('returns 503 when nothing is stored and Cloudflare had nothing either', async () => {
    vi.mocked(getLatestPairs).mockResolvedValue(null);
    const res = await request(app).get('/api/pairs?layer=L7');
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ error: 'No data stored yet. Please try again later.' });
  });

  it('returns 500 without details when the database fails', async () => {
    vi.mocked(getLatestPairs).mockRejectedValue(new Error('connect ECONNREFUSED'));
    vi.spyOn(console, 'error').mockImplementation(() => {});
    const res = await request(app).get('/api/pairs?layer=L7');
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: 'Internal server error' });
  });

  it('answers 304 when the client already has the same data', async () => {
    const first = await request(app).get('/api/pairs?layer=L7');
    const second = await request(app)
      .get('/api/pairs?layer=L7')
      .set('If-None-Match', first.headers.etag as string);
    expect(second.status).toBe(304);
  });
});

describe('GET /api/locations', () => {
  it.each([
    ['L3', 'origin', 'bytes'],
    ['L3', 'target', 'bytes'],
    ['L7', 'origin', 'requests'],
    ['L7', 'target', 'requests'],
  ])('returns %s %s locations', async (layer, role, unit) => {
    const res = await request(app).get(`/api/locations?layer=${layer}&role=${role}`);
    expect(res.status).toBe(200);
    expect(res.body.data[0]).toMatchObject({ layer, role, rank: 1 });
    expect(res.body.meta.units[0].value).toBe(unit);
    expect(getLatestLocations).toHaveBeenCalledWith(layer, role, '7d');
  });

  it('requires a valid role', async () => {
    const res = await request(app).get('/api/locations?layer=L7&role=attacker');
    expect(res.status).toBe(400);
  });
});

describe('GET /api/status', () => {
  it('returns the last run and the stored datasets', async () => {
    vi.mocked(getStatus).mockResolvedValueOnce({ lastRun: null, datasets: [] });
    const res = await request(app).get('/api/status');
    expect(res.status).toBe(200);
    expect(res.headers['cache-control']).toBe('no-cache');
    expect(res.body).toEqual({ lastRun: null, datasets: [] });
  });
});

it('returns 404 JSON for unknown routes', async () => {
  const res = await request(app).get('/api/nope');
  expect(res.status).toBe(404);
  expect(res.body).toEqual({ error: 'Not found' });
});
