import { Router } from 'express';
import type { RadarService } from '../services/radar.js';
import { baseQuery, sendInvalidQuery, setCacheHeaders } from './query.js';

/** GET /api/pairs?layer=L3|L7&range=7d&limit=100 */
export function pairsRouter(radar: RadarService) {
  const router = Router();

  router.get('/', async (req, res) => {
    const query = baseQuery.safeParse(req.query);
    if (!query.success) return sendInvalidQuery(res, query.error);

    const { layer, range, limit } = query.data;
    const dataset = await radar.getPairs(layer, range, limit);
    setCacheHeaders(res);
    res.json(dataset);
  });

  return router;
}
