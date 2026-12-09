import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { DATASETS, parseLocations, parsePairs, type DatasetKey } from '../src/lib/cloudflare.js';
import { clearMemory } from '../src/lib/data.js';
import { runIngestion } from '../src/lib/ingest.js';
import { app } from '../src/server.js';
import { fixture, snapshotRow } from './helpers.js';

// Fake database, so the tests don't need one
const db = vi.hoisted(() => ({
  findFirst: vi.fn(),
  findMany: vi.fn(),
  lastRun: vi.fn(),
}));
vi.mock('../src/lib/db.js', () => ({
  prisma: {
    datasetSnapshot: { findFirst: db.findFirst, findMany: db.findMany },
    ingestionRun: { findFirst: db.lastRun },
  },
}));
// ...and fake Cloudflare refreshes (tested in data.test.ts)
vi.mock('../src/lib/ingest.js', () => ({ runIngestion: vi.fn(), startDailyRefresh: vi.fn() }));

const CLIENT_ORIGIN = 'http://localhost:5173';
// Fresh data (fetched just now), so requests don't start a Cloudflare refresh
const FETCHED_AT = new Date().toISOString();

// The "database" answers with the saved real Cloudflare responses
function storedSnapshot(args: { where: { datasetKey: DatasetKey } }) {
  const key = args.where.datasetKey;
  const { layer, role } = DATASETS[key];
  const dataset = role
    ? parseLocations(fixture(key), layer, role, FETCHED_AT)
    : parsePairs(fixture(key), layer, FETCHED_AT);
  return snapshotRow(dataset);
}

beforeEach(() => {
  clearMemory();
  vi.mocked(runIngestion).mockResolvedValue({
    runId: 1,
    status: 'success',
    stored: 0,
    unchanged: 1,
    failed: 0,
  });
  db.findFirst.mockReset().mockImplementation(async (args) => storedSnapshot(args));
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
      dateStart: '2026-11-30T14:00:00.000Z',
      normalization: 'PERCENTAGE',
      units: [{ name: '*', value: 'requests' }],
      fetchedAt: FETCHED_AT,
    });
    expect(res.body.data[0]).toMatchObject({ layer: 'L7', originCode: 'US', rank: 1 });
    expect(typeof res.body.data[0].value).toBe('number');
    expect(db.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { datasetKey: 'l7Pairs', dateRange: '7d' } }), // default range
    );
  });

  it('cuts the list to the requested limit', async () => {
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
    expect(db.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { datasetKey: 'l3Pairs', dateRange: '90d' } }),
    );
  });

  it.each([
    ['missing layer', ''],
    ['unknown layer', 'layer=L4'],
    ['lowercase layer', 'layer=l7'],
    ['bad range', 'layer=L7&range=365d'],
    ['zero limit', 'layer=L7&limit=0'],
    ['non-numeric limit', 'layer=L7&limit=abc'],
  ])('rejects %s with 400', async (_label, qs) => {
    const res = await request(app).get(`/api/pairs?${qs}`);
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Invalid query');
    expect(db.findFirst).not.toHaveBeenCalled();
  });

  it('returns 503 when nothing is stored and Cloudflare had nothing either', async () => {
    db.findFirst.mockResolvedValue(null);
    const res = await request(app).get('/api/pairs?layer=L7');
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ error: 'No data stored yet. Please try again later.' });
  });

  it('returns 500 without details when the database fails', async () => {
    db.findFirst.mockRejectedValue(new Error('connect ECONNREFUSED'));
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
    ['L3', 'origin', 'bytes', 'l3Origins'],
    ['L3', 'target', 'bytes', 'l3Targets'],
    ['L7', 'origin', 'requests', 'l7Origins'],
    ['L7', 'target', 'requests', 'l7Targets'],
  ])('returns %s %s locations', async (layer, role, unit, key) => {
    const res = await request(app).get(`/api/locations?layer=${layer}&role=${role}`);
    expect(res.status).toBe(200);
    expect(res.body.data[0]).toMatchObject({ layer, role, rank: 1 });
    expect(res.body.meta.units[0].value).toBe(unit);
    expect(db.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({ where: { datasetKey: key, dateRange: '7d' } }),
    );
  });

  it('requires a valid role', async () => {
    const res = await request(app).get('/api/locations?layer=L7&role=attacker');
    expect(res.status).toBe(400);
  });
});

describe('GET /api/status', () => {
  it('returns the last run and the stored datasets', async () => {
    db.lastRun.mockResolvedValueOnce(null);
    db.findMany.mockResolvedValueOnce([]);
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
