import request from 'supertest';
import { describe, expect, it, vi } from 'vitest';
import { createApp } from '../src/app.js';
import { RadarError, type RadarGet } from '../src/cloudflare/client.js';
import { ENDPOINTS, type DatasetKey } from '../src/cloudflare/endpoints.js';
import { createRadarService } from '../src/services/radar.js';
import { fixture } from './helpers.js';

const CLIENT_ORIGIN = 'http://localhost:5173';

const fixtureByPath = Object.fromEntries(
  (Object.keys(ENDPOINTS) as DatasetKey[]).map((key) => [ENDPOINTS[key].path, key]),
);

/** App with the Cloudflare client mocked: it answers from tests/fixtures. */
function setup(radarGet?: RadarGet) {
  const mockGet = vi.fn<RadarGet>(
    radarGet ?? (async (path) => fixture(fixtureByPath[path] as string)),
  );
  const app = createApp({ clientOrigin: CLIENT_ORIGIN, radar: createRadarService(mockGet) });
  return { app, mockGet };
}

describe('GET /api/health', () => {
  it('returns ok', async () => {
    const res = await request(setup().app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });
});

describe('GET /api/pairs', () => {
  it('returns parsed pairs with meta for L7', async () => {
    const { app, mockGet } = setup();
    const res = await request(app).get('/api/pairs?layer=L7');

    expect(res.status).toBe(200);
    expect(res.headers['access-control-allow-origin']).toBe(CLIENT_ORIGIN);
    expect(res.headers['cache-control']).toBe('public, max-age=60');
    expect(res.body.meta).toMatchObject({
      dateStart: '2026-11-30T14:00:00Z',
      normalization: 'PERCENTAGE',
      units: [{ name: '*', value: 'requests' }],
    });
    expect(res.body.meta.fetchedAt).toEqual(expect.any(String));
    expect(res.body.data[0]).toMatchObject({ layer: 'L7', originCode: 'US', rank: 1 });
    expect(typeof res.body.data[0].value).toBe('number');

    // Default range 7d, always fetched at Radar's max limit.
    expect(mockGet).toHaveBeenCalledWith('/radar/attacks/layer7/top/attacks', {
      format: 'json',
      dateRange: '7d',
      limit: '200',
    });
  });

  it('slices to the requested limit', async () => {
    const res = await request(setup().app).get('/api/pairs?layer=L3&limit=5');
    expect(res.body.data).toHaveLength(5);
    expect(res.body.data.map((p: { rank: number }) => p.rank)).toEqual([1, 2, 3, 4, 5]);
  });

  it('trims a limit above 200 instead of rejecting it', async () => {
    const res = await request(setup().app).get('/api/pairs?layer=L3&limit=5000');
    expect(res.status).toBe(200);
    expect(res.body.data).toHaveLength(25); // all the fixture has
  });

  it('passes the chosen range to Radar', async () => {
    const { app, mockGet } = setup();
    await request(app).get('/api/pairs?layer=L3&range=90d');
    expect(mockGet).toHaveBeenCalledWith(
      '/radar/attacks/layer3/top/attacks',
      expect.objectContaining({ dateRange: '90d' }),
    );
  });

  it('calls Cloudflare once for many requests of the same dataset', async () => {
    const { app, mockGet } = setup();
    await Promise.all(
      ['5', '25', '100', '200'].map((limit) =>
        request(app).get(`/api/pairs?layer=L7&limit=${limit}`),
      ),
    );
    await request(app).get('/api/pairs?layer=L7');
    expect(mockGet).toHaveBeenCalledTimes(1);
  });

  it.each([
    ['missing layer', ''],
    ['unknown layer', 'layer=L4'],
    ['lowercase layer', 'layer=l7'],
    ['bad range', 'layer=L7&range=365d'],
    ['zero limit', 'layer=L7&limit=0'],
    ['non-numeric limit', 'layer=L7&limit=abc'],
  ])('rejects %s with 400', async (_label, qs) => {
    const { app, mockGet } = setup();
    const res = await request(app).get(`/api/pairs?${qs}`);
    expect(res.status).toBe(400);
    expect(res.body.error).toBe('Invalid query');
    expect(mockGet).not.toHaveBeenCalled();
  });

  it('returns 502 when Cloudflare fails and nothing is cached', async () => {
    const { app } = setup(() => Promise.reject(new RadarError('Radar HTTP 503', 503)));
    const res = await request(app).get('/api/pairs?layer=L7');
    expect(res.status).toBe(502);
    expect(res.body).toEqual({ error: 'Data source unavailable. Please try again later.' });
  });

  it('returns 502 when the response does not match the schema', async () => {
    const { app } = setup(async () => fixture('l7Pairs.malformed'));
    const res = await request(app).get('/api/pairs?layer=L7');
    expect(res.status).toBe(502);
  });

  it('returns an empty list when Radar has no rows', async () => {
    const empty = fixture('l7Pairs') as { result: { top_0: unknown[] } };
    empty.result.top_0 = [];
    const res = await request(setup(async () => empty).app).get('/api/pairs?layer=L7');
    expect(res.status).toBe(200);
    expect(res.body.data).toEqual([]);
  });

  it('answers 304 when the client already has the same data', async () => {
    const { app } = setup();
    const first = await request(app).get('/api/pairs?layer=L7');
    const second = await request(app)
      .get('/api/pairs?layer=L7')
      .set('If-None-Match', first.headers.etag as string);
    expect(second.status).toBe(304);
  });
});

describe('GET /api/locations', () => {
  it.each([
    ['L3', 'origin', '/radar/attacks/layer3/top/locations/origin', 'bytes'],
    ['L3', 'target', '/radar/attacks/layer3/top/locations/target', 'bytes'],
    ['L7', 'origin', '/radar/attacks/layer7/top/locations/origin', 'requests'],
    ['L7', 'target', '/radar/attacks/layer7/top/locations/target', 'requests'],
  ])('returns %s %s locations', async (layer, role, path, unit) => {
    const { app, mockGet } = setup();
    const res = await request(app).get(`/api/locations?layer=${layer}&role=${role}`);

    expect(res.status).toBe(200);
    expect(res.body.data[0]).toMatchObject({ layer, role, rank: 1 });
    expect(res.body.meta.units[0].value).toBe(unit);
    expect(mockGet).toHaveBeenCalledWith(path, expect.objectContaining({ dateRange: '7d' }));
  });

  it('requires a valid role', async () => {
    const res = await request(setup().app).get('/api/locations?layer=L7&role=attacker');
    expect(res.status).toBe(400);
  });
});

it('returns 404 JSON for unknown routes', async () => {
  const res = await request(setup().app).get('/api/nope');
  expect(res.status).toBe(404);
  expect(res.body).toEqual({ error: 'Not found' });
});
