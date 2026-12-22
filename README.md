# ChuvaSP

Live map of rain in the São Paulo metro area, from the automatic stations published by SIBH (SP Águas). A sibling of FocosBR, which does the same for fire hotspots.

Built with TanStack Start, Mantine, MapLibre GL and MongoDB, on Bun.

## What it shows

- Rain over the last 1, 6 or 24 hours at about 400 stations in the 39 municipalities.
- Where it rained most, and the stations nearest to you. Your location never leaves the browser.
- Stations that sent nothing, drawn differently from stations that measured no rain.
- How old the data is, and whether the last collection failed.

River levels, official warnings and flooded streets are planned: see the [design](docs/superpowers/specs/2026-12-22-chuvasp-design.md).

## Limits

- Readings are automatic and unvalidated. This is not an emergency service: in Brazil, call Defesa Civil at 199.
- SIBH's API is undocumented and can change without notice.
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

Without `MONGODB_TEST_URI`, the database tests are skipped. Tests never call SIBH.
