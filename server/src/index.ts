import { createApp } from './app.js';
import { createRadarClient } from './cloudflare/client.js';
import { loadConfig } from './config.js';
import { createRadarService } from './services/radar.js';

const config = loadConfig();
const radar = createRadarService(createRadarClient({ token: config.CLOUDFLARE_API_TOKEN }));
const app = createApp({ clientOrigin: config.CLIENT_ORIGIN, radar });

app.listen(config.PORT, () => {
  console.log(`ThreatScope API listening on http://localhost:${config.PORT}`);
});
