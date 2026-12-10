// The entry point: creates the Express app, wires up the routes, and starts listening.
//
// How a request flows through the server:
//   GET /api/pairs?layer=L7
//     → server.ts            (CORS header, then hands /api/... to the router)
//     → routes/attack-routes.ts       (/pairs → getPairs)
//     → controllers/attack-controllers.ts (checks the query, sends the JSON)
//     → lib/data.ts          (memory → database → Cloudflare)
//     → lib/ingest.ts + lib/cloudflare.ts (only when the data needs refreshing)
import express from "express";
import { startDailyRefresh } from "./lib/ingest.js";
import attackRouter from "./routes/attack-routes.js";

// Settings come from server/.env (loaded by Node's --env-file flag) or from the host
const PORT = Number(process.env.PORT) || 4000;
const CLIENT_ORIGIN = process.env.CLIENT_ORIGIN || "http://localhost:5173";

export const app = express();
app.disable("x-powered-by");

// CORS: browsers only let a web page read our responses if this header names its site.
// So only our own website (CLIENT_ORIGIN) can use the API from a browser.
app.use((_req, res, next) => {
  res.setHeader("Access-Control-Allow-Origin", CLIENT_ORIGIN);
  next(); // carry on to the routes below
});

// Render calls this to check the server is up
app.get("/api/health", (_req, res) => {
  res.json({ status: "ok" });
});
app.use("/api", attackRouter);

// Any URL not matched above
app.use((_req, res) => {
  res.status(404).json({ error: "Not found" });
});

// Start the server (tests import `app` without starting it)
if (process.env.NODE_ENV !== "test") {
  // Stop early with a clear message. Print only the names, never the values (they are secret).
  for (const name of ["CLOUDFLARE_API_TOKEN", "DATABASE_URL"]) {
    const value = process.env[name];
    if (!value || value === "replace_me") {
      console.error(
        `${name} is missing in server/.env (or in the host's settings)`,
      );
      process.exit(1);
    }
  }

  app.listen(PORT, () => {
    console.log(`ThreatScope API listening on http://localhost:${PORT}`);
  });

  // Data is refreshed when visitors need it (lib/data.ts) and once a day
  startDailyRefresh();
}
