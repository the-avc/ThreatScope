import { Router } from 'express';
import { getStatus } from '../db/queries.js';

/** GET /api/status: the last ingest run, and when each dataset was last stored. */
export const statusRouter = Router();

statusRouter.get('/', async (_req, res) => {
  res.setHeader('Cache-Control', 'no-cache');
  res.json(await getStatus());
});
