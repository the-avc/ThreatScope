import { createApp } from './app.js';
import { loadConfig } from './config.js';

// The API only reads from the database. Cloudflare is called by `npm run ingest`.
const config = loadConfig();
const app = createApp(config.CLIENT_ORIGIN);

app.listen(config.PORT, () => {
  console.log(`ThreatScope API listening on http://localhost:${config.PORT}`);
});
