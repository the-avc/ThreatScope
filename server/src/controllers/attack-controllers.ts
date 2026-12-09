import type { Request, Response } from 'express';
import { DATE_RANGES, MAX_LIMIT } from '../lib/cloudflare.js';
import { findLocations, findPairs } from '../lib/data.js';
import { prisma } from '../lib/db.js';
import type { DateRange, Layer } from '../types.js';

// Read ?layer=L3|L7&range=7d&limit=200. Returns the values, or a message saying what's wrong.
function readQuery(query: Request['query']) {
  const layer = query.layer;
  const range = query.range ?? '7d';
  const limit = query.limit === undefined ? MAX_LIMIT : Number(query.limit);

  if (layer !== 'L3' && layer !== 'L7') return { problem: 'layer must be L3 or L7' };
  if (!DATE_RANGES.includes(range as DateRange)) {
    return { problem: `range must be one of ${DATE_RANGES.join(', ')}` };
  }
  if (!Number.isInteger(limit) || limit < 1) return { problem: 'limit must be a positive number' };

  // A limit above Radar's maximum (200) is trimmed, not rejected
  return { layer: layer as Layer, range: range as DateRange, limit: Math.min(limit, MAX_LIMIT) };
}

function sendServerError(res: Response, error: unknown) {
  // Log only the message, never connection details
  console.error('[api] error:', error instanceof Error ? error.message : error);
  res.status(500).json({ error: 'Internal server error' });
}

// GET /api/pairs?layer=L7&range=7d&limit=200
export const getPairs = async (req: Request, res: Response) => {
  try {
    const query = readQuery(req.query);
    if ('problem' in query) {
      return res.status(400).json({ error: 'Invalid query', details: query.problem });
    }

    const dataset = await findPairs(query.layer, query.range);
    if (!dataset) {
      return res.status(503).json({ error: 'No data stored yet. Please try again later.' });
    }

    // Short browser cache; Express adds an ETag, so unchanged data comes back as a cheap 304
    res.setHeader('Cache-Control', 'public, max-age=60');
    res.json({ meta: dataset.meta, data: dataset.data.slice(0, query.limit) });
  } catch (error) {
    sendServerError(res, error);
  }
};

// GET /api/locations?layer=L7&role=origin|target&range=7d&limit=200
export const getLocations = async (req: Request, res: Response) => {
  try {
    const query = readQuery(req.query);
    if ('problem' in query) {
      return res.status(400).json({ error: 'Invalid query', details: query.problem });
    }
    const role = req.query.role;
    if (role !== 'origin' && role !== 'target') {
      return res
        .status(400)
        .json({ error: 'Invalid query', details: 'role must be origin or target' });
    }

    const dataset = await findLocations(query.layer, role, query.range);
    if (!dataset) {
      return res.status(503).json({ error: 'No data stored yet. Please try again later.' });
    }

    res.setHeader('Cache-Control', 'public, max-age=60');
    res.json({ meta: dataset.meta, data: dataset.data.slice(0, query.limit) });
  } catch (error) {
    sendServerError(res, error);
  }
};

// GET /api/status: the last ingest run, and when each dataset was last stored
export const getStatus = async (_req: Request, res: Response) => {
  try {
    const lastRun = await prisma.ingestionRun.findFirst({ orderBy: { id: 'desc' } });

    // Newest snapshot of each dataset + range
    const datasets = await prisma.datasetSnapshot.findMany({
      distinct: ['datasetKey', 'dateRange'],
      orderBy: [{ datasetKey: 'asc' }, { dateRange: 'asc' }, { fetchedAt: 'desc' }],
      select: { datasetKey: true, dateRange: true, lastUpdated: true, fetchedAt: true },
    });

    res.setHeader('Cache-Control', 'no-cache');
    res.json({ lastRun, datasets });
  } catch (error) {
    sendServerError(res, error);
  }
};
