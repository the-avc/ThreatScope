import { Router } from 'express';
import { z } from 'zod';
import { getLatestLocations } from '../db/queries.js';
import { baseQuery, sendInvalidQuery, sendNoData, setCacheHeaders } from './query.js';

const locationsQuery = baseQuery.extend({ role: z.enum(['origin', 'target']) });

/** GET /api/locations?layer=L3|L7&role=origin|target&range=7d&limit=200 */
export const locationsRouter = Router();

locationsRouter.get('/', async (req, res) => {
  const query = locationsQuery.safeParse(req.query);
  if (!query.success) return sendInvalidQuery(res, query.error);

  const { layer, role, range, limit } = query.data;
  const dataset = await getLatestLocations(layer, role, range);
  if (!dataset) return sendNoData(res);

  setCacheHeaders(res);
  res.json({ meta: dataset.meta, data: dataset.data.slice(0, limit) });
});
