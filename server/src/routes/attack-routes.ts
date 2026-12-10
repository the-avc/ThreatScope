import { Router } from 'express';
import { getLocations, getPairs, getStatus } from '../controllers/attack-controllers.js';

// The attack API's URLs. server.ts mounts this router at /api, so '/pairs' here is /api/pairs.
const router = Router();

router.get('/pairs', getPairs);
router.get('/locations', getLocations);
router.get('/status', getStatus);

export default router;
