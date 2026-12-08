import { Router } from 'express';
import { getLatestPairs } from '../db/queries.js';
import { baseQuery, sendInvalidQuery, sendNoData, setCacheHeaders } from './query.js';

/** GET /api/pairs?layer=L3|L7&range=7d&limit=200 */
export const pairsRouter = Router();

pairsRouter.get('/', async (req, res) => {
  const query = baseQuery.safeParse(req.query);
  if (!query.success) return sendInvalidQuery(res, query.error);

  const { layer, range, limit } = query.data;
  const dataset = await getLatestPairs(layer, range);
  if (!dataset) return sendNoData(res);

  setCacheHeaders(res);
  res.json({ meta: dataset.meta, data: dataset.data.slice(0, limit) });
});
