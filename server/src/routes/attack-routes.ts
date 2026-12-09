import { Router } from 'express';
import { getLocations, getPairs, getStatus } from '../controllers/attack-controllers.js';

const router = Router();

router.get('/pairs', getPairs);
router.get('/locations', getLocations);
router.get('/status', getStatus);

export default router;
