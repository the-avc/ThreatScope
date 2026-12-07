# ThreatScope

A web app that visualises **Cloudflare Radar's aggregated DDoS attack data** on a 3D globe.
Arcs show reported origin → target relationships between countries. They are **not** live traffic.

> Status: early development (v0.1 — setup and data check).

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
```

## Data attribution

Data: [Cloudflare Radar](https://radar.cloudflare.com/) (CC BY-NC 4.0).
