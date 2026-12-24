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
  DB --> City[GET /cities/:slug<br>and /api/cities/:slug]
  City --> CDN
  OpenFreeMap[OpenFreeMap tiles] --> Browser
  SIBH -->|one station, on demand| Station[GET /api/stations/:id]
  Station --> CDN
```

## Collection

`POST /api/collect` runs six collectors at the same time: rain, levels, warnings, floods, and two for past days (daily rain totals and the rain near floods). One failing source doesn't stop the others. The response is 200 when the first four worked, 502 when any of them failed and 503 when the database did.

- **Rain and levels** read three time windows from SIBH each, and rain reads three more for INMET's stations, whose readings SIBH stamps [3 hours early](data-sources.md#sibh). If any window fails, nothing from that collector is stored and the previous data stays.
- **Warnings** read INMET and Cemaden separately.
- **Floods** make one request at a time to CGE: today, then yesterday until noon and for as long as one of its floods is open, then up to 6 past days missing from the history. Cut-offs stop new requests early enough to finish within the function's 60 seconds.

The two collectors for past days handle at most one day per run and start no request more than 25 seconds into it. Their failures don't make the answer 502, since the map doesn't need them and a later run tries again: they are logged, and `rainDays` or `floodRain` in the response says `"ok": false`.

- **Daily totals** (`src/features/month/`). From 02:00 in Brasília, it reads yesterday or, when that is stored, the day before if it is missing and SIBH [still reaches it](data-sources.md#totals-for-a-past-day). A station's total is the window from the day's start minus the window from its end, and it is left out unless it was [heard all day](data-sources.md#a-days-readings). A stored day is never read again. The day's month is rebuilt from its days, and a gauge that measured under 20% of what two of its three nearest neighbours did, over the same days and when they had at least 20 mm, is marked `suspect`.
- **Rain near floods** (`src/features/floods/rain.ts`). It takes the newest day with floods that is older than yesterday and was last read after it ended. For each placed flood, it sums the readings from 2 hours before its start to 1 hour after, at the nearest of up to 3 [accepted gauges](data-sources.md#which-gauges-speak-for-a-flood) within 3 km that has few readings missing. A flood without one has no rain, never 0. A day is redone when CGE's page is read again or `RAIN_VERSION` rises. A failed day waits 24 hours.

Runs may overlap. An older run can't replace a newer one's floods, a source's last success never moves back, and two rain runs in the same 15 minutes share one snapshot.

## Database

| Collection   | One document per            | Kept                                                          |
| ------------ | --------------------------- | ------------------------------------------------------------- |
| `snapshots`  | 15-minute rain run          | 7 days (TTL index on `at`)                                    |
| `stations`   | rain station                | Forever; hidden 7 days after its last reading                 |
| `levels`     | river station, latest state | Forever; hidden the same way                                  |
| `warnings`   | INMET or Cemaden warning    | Forever; shown while its source's last good read lists it     |
| `floods`     | flood on CGE's page         | Forever; counted while the last good read of its day lists it |
| `floodDays`  | day read from CGE           | Forever; `readAt: null` means the day was never read          |
| `floodRain`  | day, its floods' rain       | Forever; served while it matches the day's last read          |
| `rainDays`   | day of station totals       | Forever                                                       |
| `rainMonths` | month of station totals     | Forever; rebuilt from its `rainDays`                          |
| `sources`    | source                      | Forever; last attempt, last success and last error            |

Indexes and collections are created by the first run that needs them. There are no migrations.

## APIs

| Route                   | Returns                                                         | CDN cache                                            |
| ----------------------- | --------------------------------------------------------------- | ---------------------------------------------------- |
| `GET /api/now`          | Everything the map shows, with each source's status (see below) | 60 s                                                 |
| `GET /api/stations/:id` | A station's last 24 hours, read from SIBH on demand             | 10 min                                               |
| `GET /api/floods`       | Days with floods, most reported streets, coverage               | 60 s                                                 |
| `GET /api/floods/:day`  | One day's floods, with the rain near them once worked out       | 60 s while the day can change or is unread, then 1 h |
| `GET /api/cities/:slug` | One city's rain, rivers and warnings                            | 3 min                                                |
| `GET /sitemap.xml`      | Every page, the 645 cities included                             | 1 day                                                |
| `GET /api/health`       | Bun version, region and whether MongoDB answers                 | None                                                 |
| `POST /api/collect`     | Each collector's result. Needs `CRON_SECRET`                    | None                                                 |

`GET /api/now?area=state` covers the whole state. Without the query, the answer has only the 39 cities of Greater São Paulo: tabs opened before December 2026 know no other city. `warnings.statewide` says that the last INMET and Cemaden reads covered the state. While it isn't true, just after the release or after a rollback, the other regions say that their warnings weren't read, never that there are none.

`GET /api/cities/:slug` is the part of `/api/now?area=state` about one city. A city without a rain station gets the three nearest, measured from the middle of its box. `months`, optional, has each station's total for this month and the last beside the [usual rain](data-sources.md#chirps); a station that is `suspect`, or where the usual is uncertain, gets no verdict. The page gives a total and the usual only with data for at least 90% of the month's days, counted up to the last day read: with less, a wet month would look dry, so it says only how many days have data. The exception is a total that already passed the whole month's usual, which missing days can't undo. When no station shown has 90% of this month's days, one line for all of them gives the most days that any has. The last month is left out when no station has 90% of it.

**Reads shared for 60 seconds.** The free cluster [limits what is read from it](operations.md#what-the-free-database-allows), so `src/lib/share-read.server.ts` keeps one copy of the whole state's answer and one of the two `rainMonths` documents in each server's memory. City pages, their API and `/api/now?area=state` share them, requests at the same time wait for the same read, and a failed read isn't kept. A read still going after 5 seconds is no longer shared: the next request starts a new one. `generatedAt` is when the copy was read. Nothing in a copy depends on the visitor, and callers must not change it.

The APIs for stations, floods and cities refuse query strings, since each one would be a new CDN entry. Pages accept them, and their canonical link leaves them out. Errors are never cached.

Response types come from the Zod schemas in `src/features/rain/schemas.ts`, `src/features/floods/history-schemas.ts` and `src/features/city/schemas.ts`. The browser validates every response with them, so one unknown value rejects the whole response in a tab that is already open. That is why new data goes in new optional fields.

## Browser

- `/` is the map. It reads `/api/now?area=state` every 3 minutes while visible, and filters, searches and measures distances in the browser. The URL holds the view: region, time window, station, warning, flood and layers. It never holds the visitor's position, city or region: "Perto de mim" changes the panel's region only in memory.
- The map draws every station. The region limits only the lists and the warnings (`src/features/area/scope.ts`).
- `public/city-shapes.json`, about 50 KB compressed, loads when a warning is chosen or "Perto de mim" is used.
- `/floods` and `/floods/:day` are the flood history. Only the day page loads the map library.
- `/cities/:slug` is one city's page, and `/cities`, in the menu, lists all 645 by region, with a search box that filters them in the browser. The panel links the chosen city, and the city of the station tapped on the map, to their pages, but never while "Perto de mim" is open.
- `/about` lists the sources, licences and limits.

### City pages

The city page is the only one with a loader, so that search engines get the data in the HTML. The CDN keeps that HTML for 3 minutes, and a browser can restore it hours later, so the page fetches `/api/cities/:slug` once on mount, then every 3 minutes while visible, and when the tab is shown again with data older than that. With the shared copy, a page can be about 4 minutes behind the database. An answer older than what the page already shows, by `generatedAt`, is ignored. Until it has mounted, ages are counted from `generatedAt`, so the server and the browser render the same. When the database can't be read, the page answers 503, says so and isn't cached. A slug with accents or capitals redirects to the right one.

Long lists show 10 stations, or every rising river if there are more, and fold the rest away. The summary says how many of the hidden rain stations have no data.

`/cities` changes only with a release, so the CDN keeps it for a day.

Links to city pages don't preload: a hover would tell the server the city, or read the database once per link. Every absolute address (canonical links and the sitemap) comes from `SITE_URL` in `src/lib/site.ts`.

`src/lib/base-map.ts` creates both maps and falls back to a plain background when OpenFreeMap can't be reached. `src/features/rain/components/map-layers.ts` holds the layers and decides what a tap selects.

## Placing floods

CGE gives a street, a direction and a reference, but no coordinates. `src/features/floods/place.ts` compares them with São Paulo's named streets from OpenStreetMap and the borders of the subprefectures from GeoSampa:

1. The street must be found in or near the flood's district.
2. If it meets the reference street at one clear corner, the place is `intersection`.
3. If the street is clear but the corner isn't, the place is `street`: the lines of that street.
4. Anything uncertain is `none`, and the flood appears only in the list.

The street file is 7 MB, stays on the server and loads on the first flood that needs it.

## Code layout

`src/features/` has one folder per subject: `area` (cities, regions and borders), `rain`, `levels`, `warnings`, `history` (a station's last 24 hours), `floods`, `city` (the city pages), `month` (daily totals and the usual rain) and `search`. `src/lib/` is shared code, `src/routes/` holds pages and APIs, and `scripts/` rebuilds the generated files.
