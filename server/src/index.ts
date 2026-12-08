import { createApp } from './app.js';
import { loadConfig } from './config.js';
import { startDailyRefresh } from './ingestion/daily.js';

const config = loadConfig();
const app = createApp(config.CLIENT_ORIGIN);

app.listen(config.PORT, () => {
  console.log(`ThreatScope API listening on http://localhost:${config.PORT}`);
});

// Data is refreshed when visitors need it (see services/datasets.ts) and once a day.
startDailyRefresh();
