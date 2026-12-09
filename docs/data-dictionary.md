# Data dictionary: Cloudflare Radar attack endpoints

Built from real responses fetched on 2026-12-07 at about 14:55 UTC (25 rows per endpoint).
Those responses are kept as test fixtures in
[`server/tests/fixtures/`](../server/tests/fixtures/).

Request used for every endpoint:

```text
GET https://api.cloudflare.com/client/v4<path>?format=json&limit=25&dateRange=7d
Authorization: Bearer <token>
```

> **A date window is required.** Without `dateRange` (or `dateStart` + `dateEnd`) Radar returns
> HTTP 400, error code `2001`: _"You must send either range or start & end dates"_.

---

## 1. Common response shape

All six endpoints return the same envelope:

```jsonc
{
  "success": true,
  "errors": [], // on failure: [{ "code": number, "message": string }], result = {}
  "result": {
    "top_0": [/* rows, see each endpoint */],
    "meta": {
      "dateRange": [{ "startTime": "2026-11-30T14:00:00Z", "endTime": "2026-12-07T14:00:00Z" }],
      "confidenceInfo": null,
      "normalization": "PERCENTAGE",
      "lastUpdated": "2026-12-07T13:15:00Z",
      "units": [{ "name": "*", "value": "bytes" }],
    },
  },
}
```

### `meta` fields

| Field            | Type (observed)                            | Notes                                                                           |
| ---------------- | ------------------------------------------ | ------------------------------------------------------------------------------- |
| `dateRange`      | `{ startTime: string; endTime: string }[]` | An **array** (one item for one window). ISO-8601 UTC. Window snaps to the hour. |
| `confidenceInfo` | `null` in all six samples                  | Should be stored as nullable JSON; its shape when not null is unknown.          |
| `normalization`  | `string`: `"PERCENTAGE"` in all six        |                                                                                 |
| `lastUpdated`    | `string` (ISO-8601 UTC)                    | **Varies by endpoint**, even within one layer (see the table below).            |
| `units`          | `{ name: string; value: string }[]`        | `name` is `"*"`. `value` is `"bytes"` for L3 and `"requests"` for L7.           |

### Row field types

| Field            | Type                               | Notes                                                                               |
| ---------------- | ---------------------------------- | ----------------------------------------------------------------------------------- |
| `*CountryAlpha2` | `string`                           | All observed values match `^[A-Z]{2}$`.                                             |
| `*CountryName`   | `string`                           | English display name.                                                               |
| `value`          | `string`, for example `"6.891587"` | Parses to a finite number in every sample. Rows are sorted by value, highest first. |
| `rank`           | `number` (integer, starts at 1)    | **Missing from L3 pairs** (see below).                                              |

---

## 2. Per-endpoint summary

| Key         | Path                                         | Row fields                                                                                              | `rank`? | Units    | `lastUpdated`        | Can draw arcs?    |
| ----------- | -------------------------------------------- | ------------------------------------------------------------------------------------------------------- | ------- | -------- | -------------------- | ----------------- |
| `l3Pairs`   | `/radar/attacks/layer3/top/attacks`          | `originCountryAlpha2`, `originCountryName`, `targetCountryAlpha2`, `targetCountryName`, `value`         | **No**  | bytes    | 2026-12-07T13:15:00Z | **Yes**           |
| `l3Origins` | `/radar/attacks/layer3/top/locations/origin` | `originCountryAlpha2`, `originCountryName`, `value`, `rank`                                             | Yes     | bytes    | 2026-12-07T13:15:00Z | No (ranking only) |
| `l3Targets` | `/radar/attacks/layer3/top/locations/target` | `targetCountryAlpha2`, `targetCountryName`, `value`, `rank`                                             | Yes     | bytes    | 2026-12-07T13:15:00Z | No (ranking only) |
| `l7Pairs`   | `/radar/attacks/layer7/top/attacks`          | `originCountryAlpha2`, `originCountryName`, `targetCountryAlpha2`, `targetCountryName`, `value`, `rank` | Yes     | requests | 2026-12-07T12:30:00Z | **Yes**           |
| `l7Origins` | `/radar/attacks/layer7/top/locations/origin` | `originCountryAlpha2`, `originCountryName`, `value`, `rank`                                             | Yes     | requests | 2026-12-07T13:30:00Z | No (ranking only) |
| `l7Targets` | `/radar/attacks/layer7/top/locations/target` | `targetCountryAlpha2`, `targetCountryName`, `value`, `rank`                                             | Yes     | requests | 2026-12-07T13:30:00Z | No (ranking only) |

All six had `normalization: "PERCENTAGE"`, `confidenceInfo: null`, 25 rows, and the same
window, `2026-11-30T14:00:00Z` → `2026-12-07T14:00:00Z`.

### What the values mean

`value` is a **percentage share** of all attack traffic of that layer in the window. L3 is
measured in bytes and L7 in requests. It is not a count of attacks. Sums of the top 25 in
these samples:

| Key         | Sum of top 25 `value` |
| ----------- | --------------------- |
| `l3Pairs`   | 45.6                  |
| `l3Origins` | 83.2                  |
| `l3Targets` | 99.99                 |
| `l7Pairs`   | 61.9                  |
| `l7Origins` | 81.9                  |
| `l7Targets` | 92.7                  |

So a pair's value is its share of **all** origin→target traffic, and the top 25 pairs do not
add up to 100%.

### Notes per layer

- **L3** (`units = bytes`): the origin is the country of the Cloudflare data center that took
  in the traffic, and the target is the attacked customer's billing country.
- **L7** (`units = requests`): the origin is the source-IP geolocation, aggregated by
  country.

---

## 3. Observations from the samples

|                                     | `l3Pairs`         | `l7Pairs`                         |
| ----------------------------------- | ----------------- | --------------------------------- |
| Same-country pairs (draw as a ring) | `US→US` (rank 1)  | `US→US` (rank 1), `IN→IN`         |
| Rows per target country             | US 18, HK 6, IN 1 | US 14, GB 3, IL 2, CA 2, others 1 |
| Most rows with the same origin      | 3                 | 6                                 |

- Targets are highly concentrated on the US. Expect most arcs to end in North America unless
  we filter.
- L3 had at most 3 rows per origin with no `limitPerLocation` sent, while L7 had up to 6. I
  haven't confirmed whether L3 applies a default limit. We should check this when we add
  `limitPerLocation` in v0.2.

---

## 4. Differences from PLAN.md Section 5

| #   | PLAN.md assumption                                            | What the real response shows                                                                                    | Impact                                                                                                                               |
| --- | ------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| 1   | Default window implied                                        | A date window is **required**; there is no default (HTTP 400, code 2001).                                       | `endpoints.ts` must always send `dateRange` (or `dateStart`/`dateEnd`). The window length needs a decision; `7d` was used here.      |
| 2   | Pair rows have `rank` (internal `rank` = "position in top_0") | `l3Pairs` rows have **no `rank`**. The other five do.                                                           | Derive `rank` from the array index (index + 1) for L3 pairs. For the others, use the API `rank` and check that it matches the index. |
| 3   | `meta.dateRange` → `dateStart`/`dateEnd`                      | `dateRange` is an **array** of `{ startTime, endTime }`.                                                        | The parser maps `dateRange[0].startTime/endTime` → `SourceMeta.dateStart/dateEnd`, and rejects an empty array.                       |
| 4   | Location rows have a code/name                                | Fields are named by role: `originCountryAlpha2`/`Name` or `targetCountryAlpha2`/`Name`.                         | A separate Zod row schema per role.                                                                                                  |
| 5   | One `lastUpdated` per layer                                   | `lastUpdated` **differs per endpoint** (L7 pairs 12:30 vs L7 locations 13:30).                                  | Keep `meta` per dataset. Don't share one timestamp across a layer.                                                                   |
| 6   | `units` like `{ name, value }`                                | Confirmed, but `name` is `"*"`. The meaning is in `value` (`bytes` / `requests`).                               | The UI label should use `units[0].value`.                                                                                            |
| 7   | `confidenceInfo` is an object                                 | It is `null` in every sample.                                                                                   | The schema must be `nullable()`.                                                                                                     |
| 8   | Pair field names                                              | **Confirmed**: `originCountryAlpha2`, `originCountryName`, `targetCountryAlpha2`, `targetCountryName`, `value`. | None.                                                                                                                                |
| 9   | `value` is a string                                           | **Confirmed**. All values are finite.                                                                           | None.                                                                                                                                |

---

## 5. Official docs vs real responses

Source: [Radar API reference: layer 7 top](https://developers.cloudflare.com/api/resources/radar/subresources/attacks/subresources/layer7/subresources/top/)
and the matching layer 3 page.

| Topic                                                       | Docs say                                                                                             | Real response                                                               | Decision for the parser                                                               |
| ----------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------- | ------------------------------------------------------------------------------------- |
| Date window                                                 | Every parameter is optional.                                                                         | `dateRange` or `dateStart`+`dateEnd` is **required** (HTTP 400, code 2001). | Always send a window.                                                                 |
| `dateRange` format                                          | `<n>d` up to `364d`, or `<n>w` up to `52w`. A `control` suffix adds the previous period. No default. | `7d` → a 7-day window snapped to the hour.                                  | Validate our own allow-list of ranges.                                                |
| `dateStart` / `dateEnd`                                     | Floored to the nearest 15 minutes.                                                                   | Not tested yet.                                                             | Needed later for v1.2 history.                                                        |
| `rank` on pair rows                                         | Not documented for **either** layer.                                                                 | L7 pairs include `rank`, L3 pairs don't.                                    | Never rely on `rank` for pairs. Always derive it from the row's position (index + 1). |
| `rank` on location rows                                     | Documented.                                                                                          | Present.                                                                    | Use it, and check it matches the position.                                            |
| `confidenceInfo`                                            | `{ level: number, annotations: [...] }`                                                              | `null`                                                                      | `nullable()` object schema.                                                           |
| `limit`                                                     | Minimum above 0. No maximum documented.                                                              | **Maximum is 200** (HTTP 400: "limit above max limit of 200").              | Fetch at most 200.                                                                    |
| `limitPerLocation` + `limitDirection` (`ORIGIN` / `TARGET`) | Only on the two **pairs** endpoints.                                                                 | Not sent yet. L3 already had at most 3 rows per origin.                     | To decide in v0.2.                                                                    |
| `normalization` param                                       | Only on pairs endpoints: `PERCENTAGE` \| `MIN_MAX`.                                                  | `PERCENTAGE`                                                                | Keep the default (`PERCENTAGE`).                                                      |
| `magnitude` (L3 pairs only)                                 | `MITIGATED_BYTES` \| `MITIGATED_ATTACKS`                                                             | Not sent. Units came back as `bytes`.                                       | Keep the default, and always show `units` from `meta`.                                |
| Layer-specific filters                                      | L3: `protocol`, `ipVersion`. L7: `mitigationProduct`, `asn`, `httpMethod`…                           | Not used.                                                                   | Out of scope until a later version.                                                   |

---

## 6. Findings at full size (limit=200, checked in v0.2)

- **Special location codes.** L7 pairs contain the origin `T1` (name `"T1"`) in lower-ranked rows:
  rows 136, 158 and 159 for `7d`, and row 96 for `90d`. In Cloudflare geolocation, `T1` means the
  **Tor network** (and `XX` means unknown). These aren't countries and have no centroid, so the
  schema accepts any 2-character code `[A-Z0-9]{2}`, and the client keeps them out of the globe
  but shows them in the table.
- **Fewer rows than requested.** L3 location rankings return fewer than 200 rows (130–155),
  because only that many countries appear. L3 and L7 pairs and L7 locations return the full 200.
- **Window snapping.** `1d`, `7d` and `14d` windows snap to the hour. The `90d` window snapped to
  midnight UTC (`2026-09-08T00:00:00Z` → `2026-12-07T00:00:00Z`).

## 7. Findings from storing snapshots (v0.4)

- **Values can change without `lastUpdated` changing.** Two back-to-back calls (about a minute
  apart, 2026-12-08) to `layer7/top/attacks` with `dateRange=7d` returned the same
  `lastUpdated` (07:30 UTC) and the same window, but slightly different values (US → US 7.1347 → 7.1459,
  CN → US 5.8056 → 5.7980). The ranks were the same. So `contentHash` covers the rows themselves, not
  just `lastUpdated`, and both versions are stored.
- **Size:** one snapshot (≤ 200 rows plus the raw JSON) takes about 37 KB in Postgres, including
  indexes. A run that stores all 36 datasets adds about 1.3 MB.
- `lastUpdated` moves in steps of 15 minutes or more; most datasets are unchanged between runs
  a few minutes apart.
