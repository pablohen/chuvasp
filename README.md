# ChuvaSP

Live map of rain, river levels and official warnings in the state of São Paulo, and flooded streets in its capital. Measurements come from the automatic stations published by SIBH (SP Águas), warnings from INMET and Cemaden, and flooded streets from CGE, the city's emergency centre. A sibling of FocosBR, which does the same for fire hotspots.

Built with TanStack Start, Mantine, MapLibre GL and MongoDB, on Bun.

## What it shows

- Rain over the last 1, 6 or 24 hours at about 1,100 stations across the state.
- Lists and warnings for one of 12 regions, or for the whole state.
- Where it rained most, and the stations nearest to you. Your location never leaves the browser.
- Whether about 660 river stations are rising, steady or falling. The app never judges flood risk.
- INMET and Cemaden warnings about rain, floods and landslides. INMET warnings about heat, cold, frost and dry air are left out.
- Flooded streets reported by CGE in the city of São Paulo: which are still active, which can't be crossed, and when they ended.
- The flood history since 1 January 2025, day by day, with the streets reported most often and the rain measured near each flood.
- An optional layer with the city's estimate of what a once-in-100-years rain would flood.
- A station's last 24 hours.
- A page for each of the 645 cities: its warnings, rivers, and rain in the last hours, this month and the last one, beside an estimate of the usual. A city without a rain station gets the three nearest.
- A search for stations, rivers and cities, which also stays in the browser.
- Stations that sent nothing, drawn differently from stations that measured no rain.
- How old the data is, and whether the last collection failed.

## Data licences

Flooded streets are found with street names and shapes © [OpenStreetMap contributors](https://www.openstreetmap.org/copyright). `src/features/floods/streets.generated.js` is a database derived from theirs, available under the [ODbL](https://opendatacommons.org/licenses/odbl/1-0/). `bun scripts/build-streets.ts` rebuilds it.

Two other sets of files are adapted from [GeoSampa](https://geosampa.prefeitura.sp.gov.br/), of the city of São Paulo, which [publishes its data](https://prefeitura.sp.gov.br/web/licenciamento/w/licen%C3%A7a-para-uso-de-dados-do-geosampa) under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). They are available under the same licence:

- `public/flood-areas/*.png`: the estimated flood areas, painted into images. `bun scripts/build-flood-areas.ts` rebuilds them from the pages kept in `.cache/flood-areas`; delete that folder to fetch the areas again, which takes 22 slow requests.
- `src/features/floods/subprefectures.json`: the borders of the subprefectures, simplified. `bun scripts/build-streets.ts` rebuilds it too, from `.cache/subprefectures.json`.

`src/features/month/normals.generated.js`, the usual rain of each month, is adapted from [CHIRPS v3](https://www.chc.ucsb.edu/data/chirps3), Climate Hazards Center, UC Santa Barbara, available under [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). The data was averaged over 1991–2020 and adjusted to what rain gauges usually catch. `bun scripts/build-normals.ts` rebuilds it.

The city borders in `public/city-shapes.json`, and the cities and regions in `src/features/area/cities.json`, come from [IBGE](https://servicodados.ibge.gov.br/api/docs/), simplified. `bun scripts/build-cities.ts` rebuilds them.

## Limits

- More than half of the 645 cities have no rain station. The app says so, and how far the nearest one is.
- Readings are automatic and unvalidated. This is not an emergency service: in Brazil, call Defesa Civil at 199.
- Flooded streets cover only the city of São Paulo, and only what CGE was told. A street that isn't listed may be flooded too.
- CGE gives street names, not coordinates. Some floods appear as a line along the street, and some only in the list.
- The estimated flood areas cover only the river basins studied so far. They don't show where it is flooded now.
- The flood history fills itself in after the first deploy, over about 30 hours.
- The sources' APIs and pages are undocumented and can change without notice.
- Data is collected every 15 minutes, so the map can lag a sudden storm.

## Documentation

- [Architecture](docs/architecture.md): how data gets from the sources to the map.
- [Data sources](docs/data-sources.md): what each source sends, and its traps.
- [Operations](docs/operations.md): settings, releases and what to do when a source fails.
- [AGENTS.md](AGENTS.md): commands and rules for changing the code.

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
