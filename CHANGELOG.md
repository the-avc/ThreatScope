# Changelog

All notable changes to this project are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and this project uses [Semantic Versioning](https://semver.org/).

## [Unreleased]

## [1.0.0] - 2026-12-10

### Added

- Speed slider in the globe controls (0.25× to 2×) for the laser streaks and target rings. The choice is remembered in the browser, and the slider is disabled while Animate is off.
- A collapsible "Display settings" section holds Rotate, Animate, Glow and Speed. It is closed by default, and its open or closed state is remembered. "Reset view" and "Table view" stay visible.
- "About the data" button in the title card (top left; just an ⓘ icon on phones). It opens a methodology dialog covering what the arcs and values mean, why this isn't live traffic, L3 vs L7, Tor and unknown origins, how fresh the data is, its limits, and the data sources. Esc, the Close button or a click outside closes it.
- GitHub Actions CI (`.github/workflows/ci.yml`): server lint, typecheck and tests, plus client lint and production build, on every push and pull request. No secrets needed.
- Deployed: the site runs on Vercel (https://threat-scope-seven.vercel.app) and the API on Render, with the database on Supabase.
- Credit to the author: "by the-avc" in the title card, a "© the-avc · Source on GitHub" line on the globe page (large screens) and the table page, a "Made by" section in the About dialog, and `<meta name="author">`.
- README: live link, CI badge, demo GIF (`docs/demo.gif`), client and server file tables, and a Measurements section with real numbers from the live app.

### Changed

- Table page: a sticky top bar with a clear "Back to globe" button (Esc also goes back) and the theme switch. Column titles stay visible while scrolling, whole rows are clickable, and "Show on globe" appears on hover or focus. On phones the table fits the screen without sideways scrolling.
- Calmer typography: sentence-case labels instead of letter-spaced capitals, with mono kept only for numbers. Panels, buttons and focus rings share one style (`src/lib/utils.ts`).
- Globe controls use on/off switches. The detail panel no longer repeats information: a pair shows its title, rank, value and meaning, and a country shows its ranks and its incoming and outgoing pairs.
- Selecting a pair or a country now filters the globe to just its arcs, rings and dots, instead of dimming everything else. The remaining arcs keep exactly the default look. Selecting a pair also flies the camera to the arc.
- Light theme: the globe page has a soft blue-grey vignette instead of a flat background.
- All times are shown in IST (Asia/Kolkata), and the data window shows times as well as dates.
- Fresher data on screen: when the server answers with old data (it is fetching newer data from Cloudflare), the page asks again after 5, 10, 20 and 40 seconds and shows "updating…". "out of date" with a Refresh button appears only if newer data still hasn't arrived. Background refreshes skip the browser cache (unchanged data is a cheap 304).
- Phones: the controls fold behind a "Controls" button, details open as a bottom sheet, the legend is shorter (and still carries the data attribution), and the globe starts zoomed out so it fits the screen.
- `npm start` and `npm run ingest` no longer need a `server/.env` file, so hosts such as Render can provide the variables directly.
- README: architecture diagram, shorter setup, deployment settings (Render and Vercel), data caveats and known limitations.
- `.gitignore` also ignores `.vercel/` and `coverage/`.
- Hand cursor on everything clickable (buttons, links, the date-range menu, the speed slider), "not allowed" on disabled controls, and a grab / grabbing hand on the globe so it is clear it can be dragged.
- Client code restructured into fewer, plainer files (26 → 14): `types.ts`, `lib/utils.ts`, `lib/hooks.ts` and `lib/theme.ts`, a flat `components/` folder and `pages/TablePage.tsx`. Tiny one-use files were folded into the files that use them, unused types were removed, and "Table view" / "Back to globe" are now plain links. No visible change.
- Server code restructured the same way (17 source files → 8), in the style of a classic Express app: `server.ts`, `routes/attack-routes.ts`, `controllers/attack-controllers.ts`, and `lib/` with `db.ts`, `cloudflare.ts`, `ingest.ts` and `data.ts`. Environment and query checks are plain `if` statements (Zod is kept only for checking Cloudflare's answers), and the Cloudflare client is one plain function with the same retry rules. API responses are unchanged, except that a 400 now gives `details` as one sentence. Tests now fake `fetch` and the Prisma client.

### Removed

- Prettier (config files, the `format` scripts and the dev dependency in both packages). Code is formatted by the editor; ESLint still checks it.
- `docs/sample-responses/` (identical copies of `server/tests/fixtures/`, plus an old fetch record) and the one-off `npm run fetch-samples` script that wrote them. `docs/data-dictionary.md` stays and now points at the fixtures.

## [0.5.0] - 2026-12-08

### Added

- On-demand refresh: the API keeps the newest data in memory. When a requested dataset is older than 15 minutes (1d, 7d, 14d) or 60 minutes (30d, 60d, 90d), the server fetches just that dataset from Cloudflare and waits up to 3 seconds for it. Otherwise it serves the stored data. When nobody visits, nothing is fetched.
- Daily refresh inside the API server: once a day it fetches all 36 datasets and deletes snapshots older than 7 days, always keeping the newest snapshot of each dataset. This also keeps Supabase's free tier from pausing.
- `IngestionRun.trigger` column (`on-demand`, `daily` or `manual`). Deleting a snapshot also deletes its rows.
- The client re-fetches pairs every 2 minutes while the tab is visible, and as soon as the visitor returns to the tab. The globe only redraws when the data actually changed.
- An "out of date" marker next to "Fetched" in the header, shown when the data is more than twice its freshness limit old.

### Changed

- `meta.fetchedAt` is now the time the server last got the data from Cloudflare.
- If nothing is stored for a dataset yet, the first request fetches it from Cloudflare.
- `npm run ingest` also runs the 7-day cleanup.

### Notes

- This replaces PLAN.md's 15-minute `node-cron` worker. Redis is not used for now. Run a single server process, because two would each run the daily refresh.

## [0.4.0] - 2026-12-08

### Added

- PostgreSQL database hosted on Supabase, managed with Prisma 7 (`@prisma/adapter-pg`). It has four tables: `IngestionRun`, `DatasetSnapshot`, `PairObservation` and `LocationObservation`.
- `npm run ingest`: fetches all 36 datasets (6 endpoints × 6 date ranges) from Cloudflare, 3 at a time, and stores them. A failed dataset doesn't stop the others, and each run is recorded as `success`, `partial` or `failed`.
- Duplicate check: each snapshot has a SHA-256 `contentHash` of its rows, `lastUpdated` and date window, unique per dataset, so unchanged data is never stored twice.
- `GET /api/status`: the last ingest run and when each dataset was last stored.
- `npm run db:migrate`, `db:deploy`, `db:generate` and `db:studio` scripts.
- Row Level Security on every table, which blocks Supabase's public REST API.

### Changed

- The API now reads the newest stored data from the database instead of calling Cloudflare, so the app keeps working when Cloudflare is unreachable. If nothing is stored yet for a dataset, the API returns `503`.
- New environment variables: `DATABASE_URL` (Supabase transaction pooler, used by the app) and `DIRECT_URL` (session pooler, used by migrations).

### Removed

- The in-memory Cloudflare cache. Caching returns with Redis in v0.5.

### Notes

- Cloudflare can return slightly different values with the same `lastUpdated` (see the data dictionary, section 7). Both versions are stored.
- The database connection is encrypted, but Supabase's certificate is not verified yet.

## [0.3.0] - 2026-12-08

### Added

- 3D globe (`react-globe.gl` on Three.js) with raised country shapes and an ocean grid texture.
- Laser arcs from origin to target for each attack pair. Each arc is a soft glow tube with bright streaks firing along it, and its width scales with the pair's share within the layer.
- Pulsing impact rings and glowing dots at target countries. Same-country pairs (for example US → US) appear as rings.
- Tor (`T1`) and unknown (`XX`) origins are drawn in grey from a labelled placeholder point in Antarctica.
- Hover tooltips using the agreed layer wording. Clicking an arc pins it, and clicking a country zooms to it and shows its target and origin ranks plus its incoming and outgoing pairs.
- L3 · Network / L7 · Application switch with plain-language explanations (L7 is the default), plus a date range picker (1–90 days).
- Globe controls: Rotate, Animation, Glow (bloom, dark theme only, remembered per browser) and Reset view.
- Dark and light themes, each with its own tuned colours and lighting. The theme follows the system setting until the user chooses one, and that choice is remembered.
- Separate table view (`#/table`) listing the same pairs accessibly. Clicking a row returns to the globe with that pair pinned.
- Header shows the data window, "Source updated" and "Fetched" times. The legend states that the arcs show aggregated observations, not live traffic.
- Loading, error (with retry) and "No data available" states. `prefers-reduced-motion` turns animation and rotation off.
- `client/scripts/build-geo.mjs`: generates country outlines (Natural Earth 1:110m) and label-point centroids (Natural Earth 1:50m and 1:10m) covering every location code the API returns.

### Changed

- The default number of pairs is now 200, Radar's maximum, in both the API and the client.
- Both packages share the root `.prettierignore`.

### Performance

- Globe accessors are memoised so a hover updates only the affected objects. Thin laser streaks are skipped when hit-testing the pointer, arc tubes use lighter geometry, and the pixel ratio is capped at 1.5.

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
