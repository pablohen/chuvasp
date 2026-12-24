# ChuvaSP: design

Status: approved 2026-12-22.

ChuvaSP is a live map of rain and floods in the São Paulo metro area. It is a sibling of FocosBR, which does the same for fire hotspots.

Items marked **(call)** were chosen while writing this design, not requested. They are the ones to check first.

## Why

- Rain, river, warning and flood data for São Paulo is public, but spread over several government sites. No single one of the sources used here shows it all together.
- The project is also a real use of Bun 1.5 with TanStack Start and MongoDB.

## Goals

1. On opening the page during a storm, see where it is raining hard, which streets are flooded and which official warnings are active.
2. Always show how old each source's data is, and which sources are failing.
3. Build a lasting, searchable history of flooded streets.

## Not in the first version

- Accounts, saved places, notifications.
- The rest of the state.
- Forecasts, LLM summaries, WebSockets.
- `bun compile`. It can be tried later on the built server; nothing depends on it.

## What would make this a failure

- **Presenting missing data as "no rain".** A silent station and a dry station must look different.
- **Issuing our own safety advice.** The app shows measurements and official warnings, and never says a route or place is safe.
- **Pretending to know exact flood locations.** Approximate positions must look approximate.

## Decisions already made

| Topic        | Decision                                                             |
| ------------ | -------------------------------------------------------------------- |
| Framework    | TanStack Start                                                       |
| Database     | MongoDB, on Atlas in São Paulo                                       |
| Runtime      | Bun 1.4 on Vercel, 1.5 elsewhere ([tested](../../platform-check.md)) |
| Hosting      | Vercel, region `gru1`                                                |
| UI           | Mantine, Phosphor icons, MapLibre                                    |
| First screen | The whole city, with a "near me" button                              |
| Repository   | Separate from FocosBR; code is copied, not shared                    |

Tooling **(call)**: `bun install`, `bun test`, `bun check`, `bun lint` and `bun fmt`, replacing pnpm, Vitest and Biome for this project only. Vite and Nitro build the app.

## Data sources

All were requested on 2026-12-22 from a computer in Brazil. None has been tested from Vercel. Most are undocumented, so every response is validated with Zod.

| Source           | Endpoint                                                                             | Notes                                                                                   |
| ---------------- | ------------------------------------------------------------------------------------ | --------------------------------------------------------------------------------------- |
| Rain             | `https://cth.daee.sp.gov.br/sibh/api/v2/measurements/now?station_type_id=2&hours=H`  | H = 1, 6, 24. Stations are under `measurements`; `value` is the total in mm             |
| Levels           | Same, with `station_type_id=1&hours=24`                                              | 676 stations statewide. `value` is an average, and units and reference heights vary     |
| Station history  | `.../api/v2/measurements?station_prefix_ids[]=N&start_date&end_date&group_type=hour` | Fetched only when a station is opened. Verified 2026-12-20, not rechecked               |
| CEMADEN alerts   | `https://painelalertas.cemaden.gov.br/wsAlertas2`                                    | All Brazil; filter by `codibge`                                                         |
| INMET warnings   | `https://apiprevmet3.inmet.gov.br/avisos/ativos`                                     | Groups `hoje` and `futuro`; `poligono` is GeoJSON inside a string; filter by `geocodes` |
| CGE floods       | `https://www.cgesp.org/v3/alagamentos.jsp?dataBusca=DD/MM/YYYY`                      | HTML; **city of São Paulo only**; `robots.txt` allows `/v3/`                            |
| Flood-risk areas | GeoSampa WFS: `geoportal:mancha_inundacao_5`, `_25`, `_100`                          | City of São Paulo only; layer names confirmed                                           |

What the check showed:

- A box around the metro area holds 459 rain stations with data in the last hour, against 521 in the last 24. The difference is exactly the "missing is not zero" case.
- Stations report every 5, 10, 60 or 1,440 minutes. Daily stations are left out of the 1 and 6-hour views.
- CGE listed 16 flood points today, and 103 on 2026-12-16. Older days work too: 2025-01-24 has 40.

**Area covered:** the 39 municipalities of the São Paulo metro area, matched by IBGE code, not by the box used above.

> Changed on 2026-12-24: the [whole state plan](../plans/2026-12-24-whole-state.md) replaces this area with all 645 cities of the state.

**Times:** store UTC and show `America/Sao_Paulo`. SIBH sends UTC. CGE times are local. INMET sends a date plus a separate local time, which must be combined. CEMADEN's timezone is unlabelled and must be confirmed before showing alert times.

## How it works

```
Vercel Schedule (every 15 min) -> /api/collect -> sources -> MongoDB
Browser -> /api/now (cached 60 s) -> MongoDB
Browser -> /api/stations/:id -> SIBH (cached 10 min)
```

**Collection**

- Every source runs independently, so one failure never blocks the others. Each has a 20-second timeout and one retry.
- A failed source keeps its last good data, with its age shown.
- Every write can be repeated safely.
- `/api/collect` rejects callers without the shared secret or the scheduler's own authentication.
- Every 15 minutes is the most frequent the free plan allows. A paid plan could use 10 minutes to match most stations.
- Each run reads CGE's page for today. The first run after midnight also re-reads yesterday, to close floods still marked active.

**Reading**

- `/api/now` returns the latest snapshot, current and upcoming warnings, today's floods and the status of each source. The browser refetches every minute while the tab is visible.
- Filtering happens in the browser, as in FocosBR.
- `/api/health` returns `Bun.version`, the Vercel region and the result of a MongoDB ping, and no secrets.

## Database

A separate database named `chuvasp`, never FocosBR's.

| Collection  | Contents                                                                                    | Rules                                      |
| ----------- | ------------------------------------------------------------------------------------------- | ------------------------------------------ |
| `stations`  | id, name, type, owner, municipality, position, reporting interval                           | Updated on each run                        |
| `snapshots` | run time, and per station: 1, 6 and 24-hour rain or level, and last reading time            | One document per run; deleted after 7 days |
| `warnings`  | source, id, severity, event, area, start, end                                               | Kept                                       |
| `floods`    | date, zone, district, street, direction, reference, start, end, status, position, precision | Kept                                       |
| `sources`   | last attempt, last success, last error                                                      | One document per source                    |

- A missing reading is stored as `null`, never `0`.
- A flood's id comes from its date, street, direction, reference and start time. A second read therefore updates it, for example when it ends.
- One document per run avoids about 167,000 rain documents a day.
- There is no geospatial index **(call)**. An earlier message proposed one, but the browser already receives all of the roughly 500 stations. "Near me" can run there, and the visitor's location never leaves their device.

## Placing floods on the map

CGE gives a street and a reference, usually a cross street, with no coordinates. **(call)** A script downloads São Paulo's named streets from OpenStreetMap once. It normalises names (`AV`, `R`, `PROF`, accents) and finds where the two streets meet.

| Precision      | Meaning                          | Display                                         |
| -------------- | -------------------------------- | ----------------------------------------------- |
| `intersection` | Both streets found and they meet | Point                                           |
| `street`       | Only the main street was found   | Highlighted street, labelled "local aproximado" |
| `none`         | No match                         | List only, with a count beside the map          |

This avoids depending on a geocoding service. Streets that share a name are resolved by CGE's district; if that is still ambiguous, the result is `none`.

## Screens

The interface is in Brazilian Portuguese and URLs are in English, as in FocosBR.

**`/`, the map**

- Rain stations coloured by accumulation, with a 1, 6 or 24-hour switch. The default is 1 hour.
- Silent stations are hollow and grey.
- Flooded streets: active or ended, passable or impassable.
- Warning areas, and level stations as an optional layer.
- Flood-risk areas as an optional layer, off by default.
- A panel (a bottom sheet on phones) with active warnings, active floods, the wettest stations and the age of each source.
- "Perto de mim" zooms to the visitor and lists the nearest stations and floods. If location is refused, the map stays as it was.
- The time window, layers and selected station live in the URL.

**Station details**, opened from the map: hourly history for the last 24 hours. Level stations show the trend only, with no "flood level" claim.

**`/floods` and `/floods/2026-12-16`**: floods by day, with a list and a map, and the streets that flood most often. Coverage dates are always stated.

**`/about`**: sources, limits, and a clear note that this is not an emergency service, with the Defesa Civil number (199).

Colours must pass the dataviz palette check in light and dark modes, and never be the only signal.

## Failure behaviour

| Situation                      | What people see                                      |
| ------------------------------ | ---------------------------------------------------- |
| One source fails               | Its last data, its age and a warning                 |
| Snapshot older than 45 minutes | A page-wide "dados desatualizados" notice            |
| MongoDB is unreachable         | An error with a retry button, never an empty dry map |
| CGE says there are no floods   | "Nenhum alagamento registrado pelo CGE"              |
| CGE's page changes shape       | Treated as a failure, not as zero floods             |

CGE's page has its own "no records" message. Zero floods is accepted only when that message is present.

## Tests

- Unit tests use saved responses for every parser, including a dry day, a heavy day (2026-12-16), active floods and a broken page.
- Street matching is tested against a hand-checked sample from 2026-12-16.
- Collection is tested against a local MongoDB: running twice changes nothing, and one failing source leaves the rest intact.
- Tests never call the real sources.
- CI runs lint, type check, tests and build.

## Build order

Each step ends deployed and usable.

1. **Prove the platform.** A bare app on Vercel with `/api/health` and a temporary route that calls every source.
2. **Live rain.** Collection, snapshots, and the map with its three time windows and "near me".
3. **Levels and warnings.** Level stations, station details, CEMADEN and INMET.
4. **Floods.** Today's floods, street matching, history from 2025-01-01, `/floods` and the flood-risk layer.

Step 1 decides these:

| Check                                 | If it fails                                                         |
| ------------------------------------- | ------------------------------------------------------------------- |
| `bunVersion: "1.5.x"` really runs 1.5 | Use the documented `1.4.x`; keep 1.5-only APIs out of deployed code |
| The MongoDB driver works on Bun       | Run the functions on Node and keep Bun for tooling                  |
| Every source answers from `gru1`      | Collect that source from another host that can reach it             |

`engines.node` stays out of `package.json`, because it makes Vercel choose Node over Bun.

The MongoDB driver has not yet been tested on Bun 1.5, because Docker was not running when this was written.

## Left to the builder

- Exact rain colour steps, icon choices and panel layout.
- How the 39 municipality codes and the simplified flood-risk shapes are generated and stored.
- Which FocosBR files to copy. Good candidates are the MongoDB client, the map setup, the page shell and the date helpers.
