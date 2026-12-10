import type { Request, Response } from "express";
import { DATE_RANGES, MAX_LIMIT, datasetKey } from "../lib/cloudflare.js";
import { findDataset } from "../lib/data.js";
import { prisma } from "../lib/db.js";
import type { DateRange, Layer, LocationsData, PairsData } from "../types.js";

// ============================================================================================
// The request handlers ("controllers") for the attack API. routes/attack-routes.ts connects
// each URL to one of these functions. Each handler:
//   1. checks the query string (?layer=L7&range=7d...) → 400 if something is wrong
//   2. gets the data from lib/data.ts (memory, the database, or Cloudflare)
//   3. sends it back as JSON
// ============================================================================================

// What readQuery gives back: EITHER an error message, OR the checked values.
// ("|" means "one or the other". Once the code has checked `error !== null`, TypeScript knows
// it's the second kind, so query.layer etc. are available.)
type QueryResult =
  | { error: string }
  | { error: null; layer: Layer; range: DateRange; limit: number };

// Read and check ?layer=L3|L7&range=7d&limit=200 (the parts /pairs and /locations share).
// req.query holds everything after the "?" in the URL, as text.
function readQuery(query: Request["query"]): QueryResult {
  // layer: required, exactly "L3" or "L7"
  const layer = query.layer;
  if (layer !== "L3" && layer !== "L7") {
    return { error: "layer must be L3 or L7" };
  }

  // range: optional, defaults to "7d". .find() returns the matching entry from our own list,
  // or undefined if the visitor sent something that's not in it (e.g. "365d").
  const rangeText = query.range ?? "7d";
  const range = DATE_RANGES.find((r) => r === rangeText);
  if (!range) {
    return { error: `range must be one of ${DATE_RANGES.join(", ")}` };
  }

  // limit: optional, defaults to 200. A limit above 200 (Radar's maximum) is trimmed, not rejected.
  const limit = query.limit === undefined ? MAX_LIMIT : Number(query.limit);
  if (!Number.isInteger(limit) || limit < 1) {
    return { error: "limit must be a positive number" };
  }

  return { error: null, layer, range, limit: Math.min(limit, MAX_LIMIT) };
}

// Send a dataset (cut to `limit` rows), or 503 if we have no data at all yet
function sendDataset(
  res: Response,
  dataset: PairsData | LocationsData | null,
  limit: number,
) {
  if (!dataset) {
    res
      .status(503)
      .json({ error: "No data stored yet. Please try again later." });
    return;
  }

  // The browser may reuse this answer for 60 seconds. Express also adds an ETag (a fingerprint
  // of the body): if the browser asks again and the data hasn't changed, Express answers
  // "304 Not Modified" with no body, which is very cheap.
  res.setHeader("Cache-Control", "public, max-age=60");
  res.json({ meta: dataset.meta, data: dataset.data.slice(0, limit) });
}

// Something broke (usually the database). Log only the message, never connection details,
// and don't show the visitor any internals.
function sendServerError(res: Response, error: unknown) {
  console.error("[api] error:", String(error));
  res.status(500).json({ error: "Internal server error" });
}

// GET /api/pairs?layer=L7&range=7d&limit=200
// The top origin → target attack pairs (the arcs on the globe)
export async function getPairs(req: Request, res: Response) {
  try {
    const query = readQuery(req.query);
    if (query.error !== null) {
      res.status(400).json({ error: "Invalid query", details: query.error });
      return;
    }

    const dataset = await findDataset(datasetKey(query.layer), query.range);
    sendDataset(res, dataset, query.limit);
  } catch (error) {
    sendServerError(res, error);
  }
}

// GET /api/locations?layer=L7&role=origin|target&range=7d&limit=200
// The top countries attacks come from (origin) or go to (target)
export async function getLocations(req: Request, res: Response) {
  try {
    const query = readQuery(req.query);
    if (query.error !== null) {
      res.status(400).json({ error: "Invalid query", details: query.error });
      return;
    }

    // role: required, "origin" or "target"
    const role = req.query.role;
    if (role !== "origin" && role !== "target") {
      res
        .status(400)
        .json({
          error: "Invalid query",
          details: "role must be origin or target",
        });
      return;
    }

    const dataset = await findDataset(
      datasetKey(query.layer, role),
      query.range,
    );
    sendDataset(res, dataset, query.limit);
  } catch (error) {
    sendServerError(res, error);
  }
}

// GET /api/status
// For checking on the server: the last ingest run, and when each dataset was last saved.
// Reads the database directly (not the memory), so it always shows the real stored state.
export async function getStatus(_req: Request, res: Response) {
  try {
    // The newest run (highest id)
    const lastRun = await prisma.ingestionRun.findFirst({
      orderBy: { id: "desc" },
    });

    // The newest snapshot of each dataset + range. distinct keeps the first row of each
    // (datasetKey, dateRange) group, and the orderBy puts the newest first in each group.
    const datasets = await prisma.datasetSnapshot.findMany({
      distinct: ["datasetKey", "dateRange"],
      orderBy: [
        { datasetKey: "asc" },
        { dateRange: "asc" },
        { fetchedAt: "desc" },
      ],
      select: {
        datasetKey: true,
        dateRange: true,
        lastUpdated: true,
        fetchedAt: true,
      },
    });

    res.setHeader("Cache-Control", "no-cache"); // always ask the server, never reuse an old answer
    res.json({ lastRun, datasets });
  } catch (error) {
    sendServerError(res, error);
  }
}
