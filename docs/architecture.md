# Architecture

How ChuvaSP works today. The [design](superpowers/specs/2026-12-22-chuvasp-design.md) records why it was built this way; where the two differ, this page follows the code.

```mermaid
flowchart LR
  Schedule[Vercel Schedule<br>every 15 min] -->|POST /api/collect| Collect
  SIBH --> Collect
  INMET --> Collect
  Cemaden --> Collect
  CGE --> Collect
  Collect --> DB[(MongoDB)]
  DB --> Now[GET /api/now]
  DB --> Floods[GET /api/floods]
  Now --> CDN
  Floods --> CDN
  CDN --> Browser
  OpenFreeMap[OpenFreeMap tiles] --> Browser
  SIBH -->|one station, on demand| Station[GET /api/stations/:id]
  Station --> CDN
```

## Collection

`POST /api/collect` runs four collectors at the same time: rain, levels, warnings and floods. Each one records its own result, so one failing source doesn't stop the others. The response is 200 when every source worked, 502 when any failed and 503 when the database did.

- **Rain and levels** read three time windows from SIBH each, and rain reads three more for INMET's stations, whose readings SIBH stamps [3 hours early](data-sources.md#sibh). If any window fails, nothing from that collector is stored and the previous data stays.
- **Warnings** read INMET and Cemaden separately.
- **Floods** make one request at a time to CGE: today, then yesterday until noon and for as long as one of its floods is open, then up to 6 past days missing from the history. Cut-offs stop new requests early enough to finish within the function's 60 seconds.

Runs may overlap. An older run can't replace a newer one's floods, a source's last success never moves back, and two rain runs in the same 15 minutes share one snapshot.

## Database

| Collection  | One document per            | Kept                                                          |
| ----------- | --------------------------- | ------------------------------------------------------------- |
| `snapshots` | 15-minute rain run          | 7 days (TTL index on `at`)                                    |
| `stations`  | rain station                | Forever; hidden 7 days after its last reading                 |
| `levels`    | river station, latest state | Forever; hidden the same way                                  |
| `warnings`  | INMET or Cemaden warning    | Forever; shown while its source's last good read lists it     |
| `floods`    | flood on CGE's page         | Forever; counted while the last good read of its day lists it |
| `floodDays` | day read from CGE           | Forever; `readAt: null` means the day was never read          |
| `sources`   | source                      | Forever; last attempt, last success and last error            |

Indexes and collections are created by the first run that needs them. There are no migrations.

## APIs

| Route                   | Returns                                                         | CDN cache                                            |
| ----------------------- | --------------------------------------------------------------- | ---------------------------------------------------- |
| `GET /api/now`          | Everything the map shows, with each source's status (see below) | 60 s                                                 |
| `GET /api/stations/:id` | A station's last 24 hours, read from SIBH on demand             | 10 min                                               |
| `GET /api/floods`       | Days with floods, most reported streets, coverage               | 60 s                                                 |
| `GET /api/floods/:day`  | One day's floods                                                | 60 s while the day can change or is unread, then 1 h |
| `GET /api/health`       | Bun version, region and whether MongoDB answers                 | None                                                 |
| `POST /api/collect`     | Each collector's result. Needs `CRON_SECRET`                    | None                                                 |

`GET /api/now?area=state` covers the whole state. Without the query, the answer has only the 39 cities of Greater São Paulo: tabs opened before December 2026 know no other city. `warnings.statewide` says that the last INMET and Cemaden reads covered the state. While it isn't true, just after the release or after a rollback, the other regions say that their warnings weren't read, never that there are none.

The station and flood routes refuse query strings, since each one would be a new CDN entry. Errors are never cached.

Response types come from the Zod schemas in `src/features/rain/schemas.ts` and `src/features/floods/history-schemas.ts`. The browser validates every response with them, so one unknown value rejects the whole response in a tab that is already open. That is why new data goes in new optional fields.

## Browser

- `/` is the map. It reads `/api/now?area=state` every 3 minutes while visible, and filters, searches and measures distances in the browser. The URL holds the view: region, time window, station, warning, flood and layers. It never holds the visitor's position, city or region: "Perto de mim" changes the panel's region only in memory.
- The map draws every station. The region limits only the lists and the warnings (`src/features/area/scope.ts`).
- `public/city-shapes.json`, about 50 KB compressed, loads when a warning is chosen or "Perto de mim" is used.
- `/floods` and `/floods/:day` are the flood history. Only the day page loads the map library.
- `/about` lists the sources, licences and limits.

`src/lib/base-map.ts` creates both maps and falls back to a plain background when OpenFreeMap can't be reached. `src/features/rain/components/map-layers.ts` holds the layers and decides what a tap selects.

## Placing floods

CGE gives a street, a direction and a reference, but no coordinates. `src/features/floods/place.ts` compares them with São Paulo's named streets from OpenStreetMap and the borders of the subprefectures from GeoSampa:

1. The street must be found in or near the flood's district.
2. If it meets the reference street at one clear corner, the place is `intersection`.
3. If the street is clear but the corner isn't, the place is `street`: the lines of that street.
4. Anything uncertain is `none`, and the flood appears only in the list.

The street file is 7 MB, stays on the server and loads on the first flood that needs it.

## Code layout

`src/features/` has one folder per subject: `area` (cities, regions and borders), `rain`, `levels`, `warnings`, `history` (a station's last 24 hours), `floods` and `search`. `src/lib/` is shared code, `src/routes/` holds pages and APIs, and `scripts/` rebuilds the generated files.
