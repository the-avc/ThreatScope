import express from 'express';
import type { Config } from './config.js';
import { healthRouter } from './routes/health.js';

/** Builds the Express app without listening, so tests can use it directly. */
export function createApp(config: Pick<Config, 'CLIENT_ORIGIN'>) {
  const app = express();
  app.disable('x-powered-by');

  // Minimal CORS: only the configured client origin may read responses.
  app.use((_req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', config.CLIENT_ORIGIN);
    res.setHeader('Vary', 'Origin');
    next();
  });

  app.use('/api/health', healthRouter);

  app.use((_req, res) => {
    res.status(404).json({ error: 'Not found' });
  });

  return app;
}
