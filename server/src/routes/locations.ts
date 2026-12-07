import { Router } from 'express';
import { z } from 'zod';
import type { RadarService } from '../services/radar.js';
import { baseQuery, sendInvalidQuery, setCacheHeaders } from './query.js';

const locationsQuery = baseQuery.extend({ role: z.enum(['origin', 'target']) });

/** GET /api/locations?layer=L3|L7&role=origin|target&range=7d&limit=100 */
export function locationsRouter(radar: RadarService) {
  const router = Router();

  router.get('/', async (req, res) => {
    const query = locationsQuery.safeParse(req.query);
    if (!query.success) return sendInvalidQuery(res, query.error);

    const { layer, role, range, limit } = query.data;
    const dataset = await radar.getLocations(layer, role, range, limit);
    setCacheHeaders(res);
    res.json(dataset);
  });

  return router;
}
