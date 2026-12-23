# ChuvaSP

Live map of rain, river levels and official warnings in the São Paulo metro area. Measurements come from the automatic stations published by SIBH (SP Águas), and warnings from INMET and Cemaden. A sibling of FocosBR, which does the same for fire hotspots.

Built with TanStack Start, Mantine, MapLibre GL and MongoDB, on Bun.

## What it shows

- Rain over the last 1, 6 or 24 hours at about 400 stations in the 39 municipalities.
- Where it rained most, and the stations nearest to you. Your location never leaves the browser.
- Whether about 220 river stations are rising, steady or falling. The app never judges flood risk.
- INMET and Cemaden warnings about rain, floods and landslides. INMET warnings about heat, cold, frost and dry air are left out.
- A station's last 24 hours.
- A search for stations, rivers and cities, which also stays in the browser.
- Stations that sent nothing, drawn differently from stations that measured no rain.
- How old the data is, and whether the last collection failed.

Flooded streets are planned: see the [design](docs/superpowers/specs/2026-12-22-chuvasp-design.md).

## Data licences

Flooded streets are found with street names and shapes © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). `src/features/floods/streets.generated.js` is a database derived from theirs, available under the [ODbL](https://opendatacommons.org/licenses/odbl/1-0/). `bun scripts/build-streets.ts` rebuilds it.

## Limits

- Readings are automatic and unvalidated. This is not an emergency service: in Brazil, call Defesa Civil at 199.
- The sources' APIs are undocumented and can change without notice.
- Data is collected every 15 minutes, so the map can lag a sudden storm.

## Run it

You need Bun 1.5 and Docker.

```sh
bun install
cp .env.example .env   # then set CRON_SECRET to any random text
docker compose up -d   # MongoDB on port 27019
bun run dev            # http://localhost:3000
```

The map is empty until the first collection. Trigger one with your `CRON_SECRET`:

```sh
set -a; . ./.env; set +a
curl -X POST -H "Authorization: Bearer $CRON_SECRET" localhost:3000/api/collect
```

## Test it

```sh
MONGODB_TEST_URI=mongodb://localhost:27019 bun test
```

Without `MONGODB_TEST_URI`, the database tests are skipped. Tests never call the real sources.
