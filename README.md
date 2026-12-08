# ThreatScope

A web app that visualises **Cloudflare Radar's aggregated DDoS attack data** on a 3D globe.
Arcs show reported origin → target relationships between countries. They are **not** live traffic.

> Status: v0.3 (globe). Next: v0.4 (database).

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
- Click a country or an arc for details. Every pair is also listed in an accessible table below
  the globe (`View all pairs as a table`, or `#/table`).

## Structure

| Folder    | What it is                                                                  |
| --------- | --------------------------------------------------------------------------- |
| `client/` | React + Vite + TypeScript + Tailwind front end                              |
| `server/` | Node.js + Express + TypeScript API (the only part that talks to Cloudflare) |
| `docs/`   | Data dictionary and saved sample responses                                  |

## Requirements

- Node.js 22 LTS (uses the built-in `--env-file` flag)
- A Cloudflare API token with the permission **Account → Radar → Read**

## Running locally

```bash
# server (port 4000)
cd server
cp .env.example .env        # then put your token in CLOUDFLARE_API_TOKEN
npm install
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
npm test                    # Vitest + Supertest (Cloudflare is mocked)
```

## API

The browser only talks to this API. It never calls Cloudflare directly.

| Endpoint             | Query                                                                                                                                                           | Returns                                 |
| -------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------- |
| `GET /api/health`    | none                                                                                                                                                            | `{ "status": "ok" }`                    |
| `GET /api/pairs`     | `layer=L3\|L7` (required), `range=1d\|7d\|14d\|30d\|60d\|90d` (default `7d`), `limit` (default `200`, which is also Radar's maximum; larger values are trimmed) | `{ meta, data: PairObservation[] }`     |
| `GET /api/locations` | as `/api/pairs`, plus `role=origin\|target` (required)                                                                                                          | `{ meta, data: LocationObservation[] }` |

`meta` carries the source's date window, `lastUpdated`, `normalization`, `units`, and the time our
server fetched the data (`fetchedAt`). Values are **percentage shares** of the layer's total. L3 is
measured in bytes and L7 in requests, so the two layers are never compared directly.

### How upstream calls are kept low

- Each dataset (endpoint × date range) is fetched **once**, always at Radar's maximum of 200 rows,
  then trimmed to the requested `limit`. A user's choice of limit never causes a new Cloudflare call.
- Results are cached in memory: 15 minutes for 1d, 7d and 14d, and 1 hour for 30d, 60d and 90d.
- Identical requests that arrive at the same time share one upstream call (single-flight).
- An expired entry is still served immediately while it refreshes in the background. If Cloudflare
  is down, the last good data stays available, along with its timestamps.
- Retries use exponential backoff with jitter, honour `Retry-After` on 429, and fail fast on any
  other 4xx.
- Responses carry an `ETag`, so browsers get `304 Not Modified` when nothing changed.

## Data attribution

- Attack data: [Cloudflare Radar](https://radar.cloudflare.com/) (CC BY-NC 4.0).
- Country outlines and points: [Natural Earth](https://www.naturalearthdata.com/) v5.1.2 (public
  domain). `client/public/countries-110m.geojson` holds the 1:110m outlines.
  `client/public/country-centroids.json` holds Natural Earth's label points (`LABEL_Y`/`LABEL_X`),
  taken from the 1:50m countries and filled from the 1:10m map units and countries for small places
  such as Réunion and Gibraltar. Regenerate both with `node scripts/build-geo.mjs` in `client/`.
