import express, { type ErrorRequestHandler } from 'express';
import { healthRouter } from './routes/health.js';
import { locationsRouter } from './routes/locations.js';
import { pairsRouter } from './routes/pairs.js';
import { statusRouter } from './routes/status.js';

/** Builds the Express app without listening, so tests can use it directly. */
export function createApp(clientOrigin: string) {
  const app = express();
  app.disable('x-powered-by');

  // CORS: only the configured client origin may read responses.
  app.use((_req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', clientOrigin);
    res.setHeader('Vary', 'Origin');
    next();
  });

  app.use('/api/health', healthRouter);
  app.use('/api/pairs', pairsRouter);
  app.use('/api/locations', locationsRouter);
  app.use('/api/status', statusRouter);

  app.use((_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  // Any unexpected error (for example the database is unreachable).
  // Log only the message, never connection details.
  const errorHandler: ErrorRequestHandler = (err, _req, res, _next) => {
    console.error('[api] error:', err instanceof Error ? err.message : err);
    res.status(500).json({ error: 'Internal server error' });
  };
  app.use(errorHandler);

  return app;
}
