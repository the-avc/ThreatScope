# Changelog

All notable changes to this project are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and this project uses [Semantic Versioning](https://semver.org/).

## [0.2.0] - 2026-12-07

### Added

- `GET /api/pairs?layer=L3|L7&range=…&limit=…` and `GET /api/locations?layer=…&role=origin|target&range=…&limit=…`, each returning `{ meta, data }`.
- Date ranges `1d`, `7d`, `14d`, `30d`, `60d`, `90d` (default `7d`). `limit` defaults to 100, and values above Radar's maximum of 200 are trimmed.
- `radarGet()` client: 10 s timeout, 3 retries with exponential backoff and jitter on network errors and 5xx, `Retry-After` on 429, and fails fast on other 4xx. The token never appears in errors or logs.
- Zod schemas and parsers that turn Radar responses into the internal model. Values must be finite numbers.
- In-memory dataset cache with one upstream call per dataset and range. Each call always fetches 200 rows, which are trimmed locally. Concurrent requests share one call (single-flight), expired data is served while it refreshes, and the last good data is kept if Cloudflare fails. Data is kept for 15 minutes (1d, 7d, 14d) or 1 hour (30d, 60d, 90d).
- `Cache-Control` and `ETag` on API responses, so unchanged data returns 304.
- Vitest and Supertest tests: parsers (including a malformed fixture), retry logic, cache, and routes with Cloudflare mocked.
- Client response types in `client/src/types/api.ts`.

### Changed

- Location codes accept Cloudflare special codes such as `T1` (Tor network) and `XX` (unknown), found in real L7 data.
- `fetch-samples` reuses the endpoint definitions from `endpoints.ts`.

## [0.1.0] - 2026-12-07

### Added

- `client/`: React + Vite + TypeScript (strict) + Tailwind app that calls the API health check and shows the result.
- `server/`: Express + TypeScript server, run with `tsx`, with `GET /api/health` returning `{ "status": "ok" }`.
- `server/src/config.ts`: environment variables validated with Zod at startup (`PORT`, `CLIENT_ORIGIN`, `CLOUDFLARE_API_TOKEN`); the server exits with a clear message and never prints values.
- Minimal CORS that allows only `CLIENT_ORIGIN`.
- `npm run fetch-samples`: calls the six Cloudflare Radar attack endpoints once and saves the raw JSON to `docs/sample-responses/`.
- `docs/data-dictionary.md`: fields, types, units, normalization and date windows for each endpoint, plus differences from the plan and from the official docs.
- ESLint and Prettier in both apps, `.env.example` files, a root `.gitignore`, and `.gitattributes` forcing LF line endings.

### Notes

- Radar requires a date window (`dateRange` or `dateStart`/`dateEnd`); samples use `dateRange=7d`.
- L3 pair rows have no `rank`, so ranks will be derived from position.
