import express, { type ErrorRequestHandler } from 'express';
import { RadarError } from './cloudflare/client.js';
import { RadarSchemaError } from './cloudflare/parsers.js';
import { healthRouter } from './routes/health.js';
import { locationsRouter } from './routes/locations.js';
import { pairsRouter } from './routes/pairs.js';
import type { RadarService } from './services/radar.js';

export interface AppDeps {
  clientOrigin: string;
  radar: RadarService;
}

/** Builds the Express app without listening, so tests can use it directly. */
export function createApp({ clientOrigin, radar }: AppDeps) {
  const app = express();
  app.disable('x-powered-by');

  // CORS: only the configured client origin may read responses.
  app.use((_req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', clientOrigin);
    res.setHeader('Vary', 'Origin');
    next();
  });

  app.use('/api/health', healthRouter);
  app.use('/api/pairs', pairsRouter(radar));
  app.use('/api/locations', locationsRouter(radar));

  app.use((_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
    if (err instanceof RadarError || err instanceof RadarSchemaError) {
      console.error(`[api] upstream error: ${err.message}`);
      res.status(502).json({ error: 'Data source unavailable. Please try again later.' });
      return;
    }
    console.error('[api] unexpected error:', err);
    res.status(500).json({ error: 'Internal server error' });
  };
  app.use(errorHandler);

  return app;
}
