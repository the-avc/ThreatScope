# ThreatScope

A web app that visualises **Cloudflare Radar's aggregated DDoS attack data** on a 3D globe.
Arcs show reported origin → target relationships between countries. They are **not** live traffic.

> Status: v0.5 (data refresh). Next: v1.0 (ship it).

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
  separate view (`View all pairs as a table`, or `#/table`).

## Structure

| Folder    | What it is                                                              |
| --------- | ----------------------------------------------------------------------- |
| `client/` | React + Vite + TypeScript + Tailwind front end                          |
| `server/` | Node.js + Express + TypeScript API, Prisma schema and the ingest script |
| `docs/`   | Data dictionary and saved sample responses                              |

## Requirements

- Node.js 22 LTS (uses the built-in `--env-file` flag)
- A Cloudflare API token with the permission **Account → Radar → Read**
- A PostgreSQL database. We use a [Supabase](https://supabase.com/) project: in the dashboard,
  **Connect → ORMs → Prisma** gives both connection strings. Use the pooler hosts
  (`*.pooler.supabase.com`): the direct host needs IPv6.

## Running locally

```bash
# server (port 4000)
cd server
cp .env.example .env        # token, DATABASE_URL (port 6543) and DIRECT_URL (port 5432)
npm install                 # also generates the Prisma client
npm run db:deploy           # creates the tables (prisma migrate deploy)
npm run ingest              # optional: fills the database now (the server also does it)
npm run dev

# client (port 5173), in a second terminal
cd client
cp .env.example .env
npm install
npm run dev
```

Fetch fresh raw samples from all six Radar endpoints:

```bash
cd server
npm run fetch-samples       # writes docs/sample-responses/*.json
npm test                    # Vitest + Supertest (Cloudflare and the database are mocked)
```

## API

The browser only talks to this API. It never calls Cloudflare directly.

| Endpoint             | Query                                                                                                                                                           | Returns                                 |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| `GET /api/health`    | none                                                                                                                                                            | `{ "status": "ok" }`                    |
| `GET /api/pairs`     | `layer=L3\|L7` (required), `range=1d\|7d\|14d\|30d\|60d\|90d` (default `7d`), `limit` (default `200`, which is also Radar's maximum; larger values are trimmed) | `{ meta, data: PairObservation[] }`     |
| `GET /api/locations` | as `/api/pairs`, plus `role=origin\|target` (required)                                                                                                          | `{ meta, data: LocationObservation[] }` |
| `GET /api/status`    | none                                                                                                                                                            | `{ lastRun, datasets[] }`               |

`meta` carries the source's date window, `lastUpdated`, `normalization`, `units`, and the time our
ingest stored the data (`fetchedAt`). Before anything is stored for a
dataset, the API answers `503`. Values are **percentage shares** of the layer's total. L3 is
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

### Server files

| File                       | What it does                                              |
| -------------------------- | --------------------------------------------------------- |
| `prisma/schema.prisma`     | The database tables                                       |
| `src/db/prisma.ts`         | Connects to the database                                  |
| `src/db/queries.ts`        | Reads the newest data for the API routes                  |
| `src/ingestion/ingest.ts`  | Fetches from Cloudflare, saves, and deletes old snapshots |
| `src/ingestion/daily.ts`   | The once-a-day full refresh                               |
| `src/services/datasets.ts` | Keeps data in memory and refreshes it on demand           |
| `scripts/ingest.ts`        | `npm run ingest`: runs the ingestion once                 |
| `src/cloudflare/*`         | Cloudflare client, endpoints, response validation         |
| `src/routes/*`             | The API endpoints                                         |

### Database tables

| Table                 | One row per                                               |
| --------------------- | --------------------------------------------------------- |
| `IngestionRun`        | `npm run ingest` run, with its status and any errors      |
| `DatasetSnapshot`     | stored Cloudflare response (one dataset + one date range) |
| `PairObservation`     | origin → target row of a pairs snapshot                   |
| `LocationObservation` | country row of an origins or targets snapshot             |

To browse the data, use Supabase's **Table Editor** or `npm run db:studio`. After changing
`schema.prisma`, run `npm run db:migrate` to update the database.

Row Level Security is turned on for every table (with no rules), which blocks Supabase's public
REST API. The server isn't affected because it connects as the database owner. The connection is
encrypted, but the certificate isn't verified yet.

## Data attribution

- Attack data: [Cloudflare Radar](https://radar.cloudflare.com/) (CC BY-NC 4.0).
- Country outlines and points: [Natural Earth](https://www.naturalearthdata.com/) v5.1.2 (public
  domain). `client/public/countries-110m.geojson` holds the 1:110m outlines.
  `client/public/country-centroids.json` holds Natural Earth's label points (`LABEL_Y`/`LABEL_X`),
  taken from the 1:50m countries and filled from the 1:10m map units and countries for small places
  such as Réunion and Gibraltar. Regenerate both with `node scripts/build-geo.mjs` in `client/`.
