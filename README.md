# ThreatScope

A web app that visualises **Cloudflare Radar's aggregated DDoS attack data** on a 3D globe.
Arcs show reported origin → target relationships between countries. They are **not** live traffic.

[![CI](https://github.com/the-avc/ThreatScope/actions/workflows/ci.yml/badge.svg)](https://github.com/the-avc/ThreatScope/actions/workflows/ci.yml)

**Live:** https://threat-scope-seven.vercel.app

![ThreatScope demo: a 3D globe with glowing attack arcs between countries](docs/demo.gif)

Made by [the-avc](https://github.com/the-avc).

## What you see

- **Arcs** (laser streaks) go from origin country to target country for the top 200 attack pairs
  of the selected layer and date range. Arc width shows the pair's share.
- **Rings** pulse at target countries. Same-country pairs (for example US → US) can't be arcs, so
  they appear as the target's ring and in the table.
- **L3 · Network layer** (cyan): packet floods, measured in bytes. The origin is the Cloudflare data
  center country that received the traffic, and the target is the attacked customer's billing country.
- **L7 · Application layer** (magenta): HTTP request floods. The origin is the country the source
  IPs geolocate to.
- **Tor (`T1`) and unknown (`XX`)** origins have no geography. They are drawn in grey from a
  labelled placeholder point in Antarctica.
- Click a country or an arc for details. Every pair is also listed in an accessible table on a
  separate view (**Table view**, or `#/table`).
- **About the data** (the ⓘ button in the title card) explains what the arcs and values mean, how fresh the data
  is, and its limits.

## Architecture

```mermaid
flowchart LR
  CF[Cloudflare Radar API] -->|on demand + once a day| API
  subgraph Render
    API[Express API<br/>newest data kept in memory]
  end
  API <-->|Prisma| DB[(Postgres on Supabase)]
  subgraph Vercel
    WEB[React + Vite site<br/>3D globe and table]
  end
  WEB -->|/api/pairs, /api/locations| API
```

- The browser only talks to our API. The Cloudflare token stays on the server.
- The API answers from memory, refreshes a dataset from Cloudflare when it gets old, and stores
  every new version in Postgres. If Cloudflare is down, stored data is still served.

## Structure

| Folder    | What it is                                                              |
| --------- | ----------------------------------------------------------------------- |
| `client/` | React + Vite + TypeScript + Tailwind front end                          |
| `server/` | Node.js + Express + TypeScript API, Prisma schema and the ingest script |
| `docs/`   | Data dictionary: what each Cloudflare field means and what we found     |

## Requirements

- Node.js 22 LTS (uses the built-in `--env-file` flag)
- A Cloudflare API token with the permission **Account → Radar → Read**
- A PostgreSQL database. We use a [Supabase](https://supabase.com/) project: in the dashboard,
  **Connect → ORMs → Prisma** gives both connection strings. Use the pooler hosts
  (`*.pooler.supabase.com`): the direct host needs IPv6.

## Running locally

Server (port 4000), four commands:

```bash
cd server
cp .env.example .env        # then fill in the token, DATABASE_URL and DIRECT_URL
npm install                 # also generates the Prisma client
npm run db:deploy           # creates the tables
npm run dev
```

Client (port 5173), three commands in a second terminal, then open http://localhost:5173:

```bash
cd client
cp .env.example .env
npm install
npm run dev
```

Other commands (in `server/`):

```bash
npm test                    # Vitest + Supertest (Cloudflare and the database are mocked)
npm run ingest              # fetch all 36 datasets now, instead of waiting for the daily run
```

GitHub Actions (`.github/workflows/ci.yml`) runs lint, typecheck and tests for the server, and
lint plus a production build for the client, on every push. It needs no secrets.

## Deployment

| Part     | Host     | Settings                                                                                                                                                                                                                          |
| -------- | -------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| API      | Render   | Root `server`, build `npm ci --include=dev`, start `npm start`, health check `/api/health`. Variables: `CLOUDFLARE_API_TOKEN`, `DATABASE_URL`, `DIRECT_URL`, `CLIENT_ORIGIN` (the site URL, no trailing slash), `NODE_VERSION=22` |
| Site     | Vercel   | Root `client`, framework Vite. Variable: `VITE_API_URL` (the API URL, no trailing slash)                                                                                                                                          |
| Database | Supabase | Run `npm run db:deploy` from your machine when the schema changes                                                                                                                                                                 |

Both hosts redeploy on every push to `main`. Never put the token or database URLs in Vercel:
`VITE_` variables end up in the public JavaScript.

## API

The browser only talks to this API. It never calls Cloudflare directly.

| Endpoint             | Query                                                                                                                                                           | Returns                                 |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| `GET /api/health`    | none                                                                                                                                                            | `{ "status": "ok" }`                    |
| `GET /api/pairs`     | `layer=L3\|L7` (required), `range=1d\|7d\|14d\|30d\|60d\|90d` (default `7d`), `limit` (default `200`, which is also Radar's maximum; larger values are trimmed) | `{ meta, data: PairObservation[] }`     |
| `GET /api/locations` | as `/api/pairs`, plus `role=origin\|target` (required)                                                                                                          | `{ meta, data: LocationObservation[] }` |
| `GET /api/status`    | none                                                                                                                                                            | `{ lastRun, datasets[] }`               |

`meta` carries the source's date window, `lastUpdated`, `normalization`, `units`, and when the
server last got the data from Cloudflare (`fetchedAt`). If nothing is stored for a dataset and
Cloudflare can't be reached, the API answers `503`. A bad query gets `400` with a short reason. Values are **percentage shares** of the layer's total. L3 is
measured in bytes and L7 in requests, so the two layers are never compared directly.

### Where the data comes from

```text
Cloudflare Radar ──▶ Postgres (Supabase) ──▶ API (keeps the newest data in memory) ──▶ browser
```

Data is refreshed **when someone is using the site**, plus once a day:

- **On demand.** Each request is answered from memory. If that dataset is older than 15 minutes
  (1, 7 and 14 day ranges) or 60 minutes (30, 60 and 90 days), the server fetches just that
  dataset from Cloudflare. It waits up to 3 seconds for it; if Cloudflare is slower, the visitor
  gets the stored data now and the new data on the next request. With nobody visiting, nothing
  is fetched.
- **Daily.** Once a day the server refreshes all 36 datasets (6 datasets × 6 date ranges) and
  deletes snapshots older than 7 days, always keeping the newest one of each dataset. This keeps
  the data current and stops Supabase's free tier from pausing.
- **In the browser**, an open page asks for newer data every 2 minutes (only while the tab is
  visible). "Fetched" shows when the server last got the data from Cloudflare, and an
  **out of date** marker appears if that is more than twice the limit above.
- Every refresh is recorded in `IngestionRun` with its trigger (`on-demand`, `daily` or
  `manual`). A failed dataset is skipped; the others are still stored. If Cloudflare is down,
  the stored data keeps being served.
- **Duplicates are skipped.** Each stored response gets a fingerprint (`contentHash`) of its rows,
  `lastUpdated` and date window. If the same fingerprint is already stored, nothing is saved.
- Run only **one** server process: two would each run the daily refresh.

### Client files

| File                      | What it does                                                            |
| ------------------------- | ----------------------------------------------------------------------- |
| `src/App.tsx`             | The globe page, which page to show (`#/table`), loading the map data    |
| `src/pages/TablePage.tsx` | The table page with all pairs                                           |
| `src/components/`         | ThreatGlobe, Header (with the controls), DetailPanel, AboutData, Legend |
| `src/lib/hooks.ts`        | Fetching from the API, auto-refresh, and remembered settings            |
| `src/lib/utils.ts`        | Formatting, layer wording, freshness checks, shared button styles       |
| `src/lib/theme.ts`        | Globe colours for the dark and light themes                             |
| `src/types.ts`            | API data shapes (a copy of the server's `src/types.ts`)                 |
| `public/`                 | Country outlines and label points (Natural Earth)                       |

### Server files

| File                                    | What it does                                                  |
| --------------------------------------- | ------------------------------------------------------------- |
| `src/server.ts`                         | Starts Express: CORS, routes, checks the env variables        |
| `src/routes/attack-routes.ts`           | The API paths (`/api/pairs`, `/api/locations`, `/api/status`) |
| `src/controllers/attack-controllers.ts` | Checks the query and sends the answer                         |
| `src/lib/data.ts`                       | Keeps data in memory and refreshes it on demand               |
| `src/lib/ingest.ts`                     | Fetches from Cloudflare, saves, cleans up, and the daily run  |
| `src/lib/cloudflare.ts`                 | Calls Cloudflare Radar and checks its answers                 |
| `src/lib/db.ts`                         | The database client (Prisma)                                  |
| `src/types.ts`                          | Our data shapes                                               |
| `prisma/schema.prisma`                  | The database tables                                           |
| `scripts/ingest.ts`                     | `npm run ingest`: runs the ingestion once                     |

### Database tables

| Table                 | One row per                                               |
| --------------------- | --------------------------------------------------------- |
| `IngestionRun`        | refresh run (manual, daily or on-demand), with its status |
| `DatasetSnapshot`     | stored Cloudflare response (one dataset + one date range) |
| `PairObservation`     | origin → target row of a pairs snapshot                   |
| `LocationObservation` | country row of an origins or targets snapshot             |

To browse the data, use Supabase's **Table Editor** or `npm run db:studio`. After changing
`schema.prisma`, run `npm run db:migrate` to update the database.

Row Level Security is turned on for every table (with no rules), which blocks Supabase's public
REST API. The server isn't affected because it connects as the database owner. The connection is
encrypted, but the certificate isn't verified yet.

## Data caveats

- **Not live traffic.** Every view is a total over a rolling period (1 to 90 days). The moving
  streaks show direction only.
- **Shares, not counts.** Values are each pair's percentage of the attack traffic Cloudflare
  reported for that layer and period. L3 (bytes) and L7 (requests) can't be compared.
- **Cloudflare's view only.** Only attacks Cloudflare saw and mitigated are included.
- **What "origin" means differs by layer.** L3 uses the country of the Cloudflare data center that
  received the traffic (source IPs can be spoofed). L7 uses the country the source IPs geolocate
  to. Neither identifies an attacker.
- **Target is a billing country**, not necessarily where the attacked servers are.
- Cloudflare sometimes changes values without changing `lastUpdated` (see
  [the data dictionary](docs/data-dictionary.md), section 7). Both versions are stored.

## Measurements

Real numbers from the live app (10 Dec 2026), not estimates.

| What                                | Result                                                                                  |
| ----------------------------------- | --------------------------------------------------------------------------------------- |
| Ingestion success rate (8–10 Dec)   | **100%**: 65 of 65 runs (4 manual, 2 daily, 59 on-demand)                               |
| Duplicate snapshots avoided         | **59 of 275 fetches (21%)** were identical to stored data, so they weren't saved again |
| Full refresh of all 36 datasets     | 29–85 seconds                                                                           |
| `/api/pairs` latency, live and warm | p50 **153 ms**, p90 307 ms, p99 488 ms; 281 requests, 0 errors                          |

Latency was measured with `autocannon` (5 connections, 10 seconds) from a home connection in India
to Render's Singapore region, so it includes the network round trip and a 200-row response. The
server itself answers from memory in a few milliseconds.

## Known limitations

- **Cold start:** on Render's free tier the API sleeps after 15 minutes without visitors, so the
  first visit after that waits up to about a minute.
- **Supabase free tier** pauses a project after about 7 days without database activity.
- **One server process only.** Two would each run the daily refresh and keep separate memory.
- **Country level only.** There are no cities, networks or individual attacks.
- **Up to the top 200 pairs** per layer and period, which is Radar's maximum.
- The database certificate isn't verified (the connection is still encrypted).

## Data attribution

- Attack data: [Cloudflare Radar](https://radar.cloudflare.com/) (CC BY-NC 4.0).
- Country outlines and points: [Natural Earth](https://www.naturalearthdata.com/) v5.1.2 (public
  domain). `client/public/countries-110m.geojson` holds the 1:110m outlines.
  `client/public/country-centroids.json` holds Natural Earth's label points (`LABEL_Y`/`LABEL_X`),
  taken from the 1:50m countries and filled from the 1:10m map units and countries for small places
  such as Réunion and Gibraltar. Regenerate both with `node scripts/build-geo.mjs` in `client/`.
