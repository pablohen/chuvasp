# AGENTS.md

Guidance for AI coding agents (and humans) working in this repository.

ChuvaSP is a TanStack Start app on Bun that maps rain, river levels and official warnings in the state of São Paulo, and flooded streets in its capital. A Vercel Schedule calls `POST /api/collect` every 15 minutes, which stores one snapshot in MongoDB. The browser polls `GET /api/now` and does all the filtering. `/cities/:slug` pages are rendered on the server, then refreshed from `/api/cities/:slug`. `/floods` and `/floods/:day` read the flood history from `/api/floods`.

Read before changing: [architecture](docs/architecture.md) (collection, database, APIs, map), [data sources](docs/data-sources.md) (what each source really sends), [operations](docs/operations.md) (settings, releases, failures). Keep them true in the same change.

Background: [design](docs/superpowers/specs/2026-12-22-chuvasp-design.md) · [plans](docs/superpowers/plans)

## Commands

| Task                       | Command                                               |
| -------------------------- | ----------------------------------------------------- |
| Dev server                 | `bun run dev`                                         |
| Local MongoDB (port 27019) | `docker compose up -d`                                |
| Format, lint, type check   | `bun fmt`, `bun lint`, `bun check`                    |
| Tests                      | `MONGODB_TEST_URI=mongodb://localhost:27019 bun test` |
| Build, run the build       | `bun run build`, `bun run start`                      |

Before calling a change done, run the format check (`bun fmt --check`), lint, type check, tests and build. For UI changes, also look at the page at 375 px and desktop, in light and dark, with the console open.

## Rules

- Bun only: no pnpm, Vitest or Biome. Never name a script `check`, `lint` or `fmt`, or Bun runs it instead of the built-in tool.
- No `engines.node` in `package.json`: Vercel would run the functions on Node.
- Vercel runs Bun 1.4, not 1.5 ([why](docs/platform-check.md)): no 1.5-only APIs in deployed code.
- Vercel region `gru1`. Database `chuvasp`.
- Interface in Brazilian Portuguese; code and URLs in English.
- Server-only code lives in `*.server.ts` and is imported lazily from routes.
- Zod schemas are the source of the API and URL types. Payload changes stay backward compatible: the CDN and open tabs hold old responses.
- Atomic Conventional Commits, on a branch.

## Data rules

- **Missing is not zero.** A silent station is `null` ("Sem dados"), a dry one is `0` ("Sem chuva"). They never look alike.
- **A run is all or nothing.** If any of SIBH's windows fails, the previous snapshot stays. A partial one would show working stations as silent.
- **A strange response is a failure**, never an empty map.
- SIBH stamps INMET's stations 3 hours early (`correctInmet`). Read them through `early`, never by their raw time.
- Stations that report once a day appear only in the 24-hour window.
- Totals above 200, 400 and 700 mm (1, 6 and 24 h) are treated as broken gauges, so as missing. The longer windows stay hidden until the spike has left them.
- Silent stations stay on the map for 7 days after their last reading.
- Never say a place or route is safe. The app shows measurements only.
- The visitor's position is never sent to the server, logged or stored. Nor are their city and region: "Perto de mim" must not write to the URL, which the server receives, or lead to a city page.
- Store UTC, show `America/Sao_Paulo`. GeoJSON order is `[longitude, latitude]`.
- Rain colours in `bands.ts` and `app.css` must match, and pass the dataviz palette validator.
- Data refreshes never move the map.
- Plain `/api/now` keeps answering with the 39 cities of Greater São Paulo, for tabs opened before the whole state. New pages ask for `?area=state`.
- A city or region without a station has no data: say so, never "Sem chuva". A list limited to a region says which, and warnings also say how many are in force elsewhere.
- A station more than about 16 km outside the city it names is dropped (`isNearCity`).
- Never add an id to `sources` in `/api/now`: tabs opened before levels and warnings accept only `"rain"`. New data goes in new optional fields.
- River levels show a trend, never a flood level. Units and reference heights vary: give centimetres only when `changeCm` is known. A new id in `IN_METRES` needs evidence in its comment.
- Word caveats so they can't pass for an all-clear: "O ChuvaSP não avalia o risco", not "Não indica risco".
- "No warnings" may be said only when both INMET and Cemaden were read recently, and, outside Greater São Paulo, only with `warnings.statewide`. One unreadable warning fails that source's whole read.
- INMET and Cemaden times are Brasília time, except Cemaden's `atualizado`, which is UTC.
- Links to city pages have `preload={false}`: a hover would tell the server the city, or read the database.
- City pages fetch again on mount: their HTML may be old.
- A city without a station shows the nearest ones, each with its city and distance, never as its own.
- A day's total is one SIBH window minus another, never a sum of snapshots.
- A month gives no verdict where the station is `suspect` or `usualAt` says `rough`. Ask `usualAt` at the station, not the city's middle.

### Floods

- CGE's page is HTML. Its date, its district totals and its summary counts must all match what was parsed, or the read fails. Zero floods needs "Não há registros".
- A day that was never read is unknown, never "no floods". Say "none today" only when today was read recently, and always next to the coverage sentence: only the city of São Paulo, only what CGE was told.
- "Active" means that CGE says so, the last read of its day still lists it, it hasn't ended, and it began less than 24 hours ago. After that it is "sem horário de fim", and yesterday's stay listed until the end of today: a long flood must not vanish.
- An uncertain place is `none`. A `street` place means "somewhere on this street", and must look approximate.
- Never add a `place.precision` value or a required flood field: open tabs would reject all of `/api/now`.
- Raise `PLACE_VERSION` when the matching rules or the street file change. Every past day is then read from CGE again, a few per run.
- Outside Greater São Paulo the flood list is replaced by a sentence (`hasFloods`): an empty list would look like no floods.
- `bun scripts/build-streets.ts` and `bun scripts/build-flood-areas.ts` rebuild the generated files. Delete their files in `.cache/` first to get new data. Never import the 7 MB street file from browser code.
- A run has 60 seconds. New requests must respect each collector's cut-off.
- Rain is never said to have fallen on a street or in a city: name the station and its distance.
- Only SAISP, SP ÁGUAS and SABESP gauges speak for a flood.
- Raise `RAIN_VERSION` when the rules in `floods/rain.ts` change.
- Brasília days come from `src/features/floods/days.ts`, on the server and in pages.

## Tests

Tests sit next to the code and use real responses from the sources, some cut down, in `fixtures/`. Database tests use a throwaway database and are skipped without `MONGODB_TEST_URI`; CI always sets it.
