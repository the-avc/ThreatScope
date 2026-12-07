import { describe, expect, it } from 'vitest';
import { RadarSchemaError, parseLocations, parsePairs } from '../src/cloudflare/parsers.js';
import { fixture, mutableFixture } from './helpers.js';

const FETCHED_AT = '2026-12-07T15:00:00.000Z';

describe('parsePairs', () => {
  it('parses the real L3 pairs response and derives rank from position', () => {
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
      RadarSchemaError,
    );
    expect(() => parsePairs(fixture('l7Pairs.malformed'), 'L7', FETCHED_AT)).toThrow(
      /top_0\.1\.value.*top_0\.2\.targetCountryAlpha2/,
    );
  });

  it.each(['NaN', 'Infinity', '', '  '])('rejects value %j', (value) => {
    const raw = mutableFixture('l3Pairs');
    raw.result.top_0[0].value = value;
    expect(() => parsePairs(raw, 'L3', FETCHED_AT)).toThrow(RadarSchemaError);
  });

  it('rejects a numeric (non-string) value', () => {
    const raw = mutableFixture('l3Pairs');
    raw.result.top_0[0].value = 4.2;
    expect(() => parsePairs(raw, 'L3', FETCHED_AT)).toThrow(RadarSchemaError);
  });

  it('rejects a response without a date window', () => {
    const raw = mutableFixture('l3Pairs');
    raw.result.meta.dateRange = [];
    expect(() => parsePairs(raw, 'L3', FETCHED_AT)).toThrow(/dateRange/);
  });

  it('rejects a failure envelope', () => {
    const raw = { success: false, errors: [{ code: 2001, message: 'x' }], result: {} };
    expect(() => parsePairs(raw, 'L3', FETCHED_AT)).toThrow(RadarSchemaError);
  });

  it('returns an empty list (not invented data) when Radar has no rows', () => {
    const raw = mutableFixture('l7Pairs');
    raw.result.top_0 = [];
    expect(parsePairs(raw, 'L7', FETCHED_AT).data).toEqual([]);
  });

  it('keeps Cloudflare special codes such as T1 (Tor), as seen in real L7 data', () => {
    const raw = mutableFixture('l7Pairs');
    Object.assign(raw.result.top_0[0], { originCountryAlpha2: 'T1', originCountryName: 'T1' });
    expect(parsePairs(raw, 'L7', FETCHED_AT).data[0]).toMatchObject({
      originCode: 'T1',
      originName: 'T1',
    });
  });

  it.each(['us', 'USA', 'U', 'U-'])('rejects location code %j', (code) => {
    const raw = mutableFixture('l7Pairs');
    raw.result.top_0[0].originCountryAlpha2 = code;
    expect(() => parsePairs(raw, 'L7', FETCHED_AT)).toThrow(RadarSchemaError);
  });

  it('accepts a non-null confidenceInfo', () => {
    const raw = mutableFixture('l7Pairs');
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

  it('rejects an origin response parsed as targets', () => {
    expect(() => parseLocations(fixture('l3Origins'), 'L3', 'target', FETCHED_AT)).toThrow(
      RadarSchemaError,
    );
  });
});
