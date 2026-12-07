# Changelog

All notable changes to this project are documented here.
The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and this project uses [Semantic Versioning](https://semver.org/).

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
