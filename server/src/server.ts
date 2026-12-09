import express from 'express';
import { startDailyRefresh } from './lib/ingest.js';
import attackRouter from './routes/attack-routes.js';

// Settings come from server/.env (loaded by Node's --env-file flag) or from the host
const PORT = Number(process.env.PORT) || 4000;
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || 'http://localhost:5173';

export const app = express();
app.disable('x-powered-by');

// Only our website may read the responses (CORS)
app.use((_req, res, next) => {
  res.setHeader('Access-Control-Allow-Origin', CLIENT_ORIGIN);
  res.setHeader('Vary', 'Origin');
  next();
});

app.get('/api/health', (_req, res) => {
  res.json({ status: 'ok' });
});
app.use('/api', attackRouter);

app.use((_req, res) => {
  res.status(404).json({ error: 'Not found' });
});

// Start the server (tests import `app` without starting it)
if (process.env.NODE_ENV !== 'test') {
  // Stop early with a clear message. Print only the names, never the values (they are secret).
  for (const name of ['CLOUDFLARE_API_TOKEN', 'DATABASE_URL']) {
    const value = process.env[name];
    if (!value || value === 'replace_me') {
      console.error(`${name} is missing in server/.env (or in the host's settings)`);
      process.exit(1);
    }
  }

  app.listen(PORT, () => {
    console.log(`ThreatScope API listening on http://localhost:${PORT}`);
  });

  // Data is refreshed when visitors need it (lib/data.ts) and once a day
  startDailyRefresh();
}
