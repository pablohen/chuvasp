# Data sources

What we learned about each source. We found no public documentation for the feeds of SIBH, INMET, Cemaden and CGE, so this comes from their real responses in December 2026. They can change without notice, and the parsers fail rather than guess.

| Source          | Gives                   | Covers                                | Read                     |
| --------------- | ----------------------- | ------------------------------------- | ------------------------ |
| SIBH (SP Águas) | Rain and river levels   | State; we keep the 39 metro cities    | Every 15 min             |
| INMET           | Weather warnings        | Brazil; we keep the metro cities      | Every 15 min             |
| Cemaden         | Flood, landslide alerts | Brazil; we keep the metro cities      | Every 15 min             |
| CGE             | Flooded streets         | City of São Paulo only                | Every 15 min             |
| GeoSampa        | Flood areas, borders    | City of São Paulo; areas only in part | By hand, with `scripts/` |
| OpenStreetMap   | Street names and shapes | City of São Paulo                     | By hand, with `scripts/` |
| OpenFreeMap     | The basemap             | World                                 | By the browser           |

Licences and credits are in the [README](../README.md#data-licences) and on `/about`. We found no published licence for the data read from SIBH, INMET, Cemaden and CGE.

## SIBH

`https://cth.daee.sp.gov.br/sibh/api/v2/measurements/now?station_type_id=2&hours=1`

- `station_type_id` is 2 for rain and 1 for river levels. `hours` sets the window: 1, 6 and 24 for rain; 1, 3 and 24 for levels.
- `value` is the window's total for rain, and its average for levels.
- **A station that sent nothing is absent from the list**, so the 24-hour list decides which stations exist, and one absent from a shorter window is "no data".
- Some stations report once a day (`measurement_gap`), so they say nothing about the last hour.
- Broken gauges send impossible totals. Above 200, 400 or 700 mm in 1, 6 or 24 hours counts as no data.
- A few stations have wrong coordinates, outside the metro area.
- **Levels have no common reference.** Most are centimetres from a local mark, some are centimetres above sea level, and two reservoirs (33578 and 33580) send metres. That is why the app shows a trend and never a flood level.
- The trend compares the last hour with the two before. A change of 10 cm or more is rising or falling, and one over 10 m is a broken sensor.
- The same sensor can be listed under two owners. Exact copies within 1 km are merged.
- `measurements?station_prefix_ids[]=…` gives one station's hours. It answers an unknown station with an empty list, not an error.

## INMET

`https://apiprevmet3.inmet.gov.br/avisos/ativos`

- `hoje` and `futuro` can hold several versions of one warning. The highest `id_sequencia` for an `id_aviso` counts.
- Read `inicio` and `fim`, which are Brasília time. The `data_*` fields end in a misleading `Z`.
- `geocodes` lists the cities by IBGE code.
- Heat, cold, frost, falling temperature and dry air are left out. Any other event is shown, even one we have never seen.

## Cemaden

`https://painelalertas.cemaden.gov.br/wsAlertas2`

- An empty list is the usual answer, so it counts only while `atualizado` is less than 3 hours old.
- `atualizado` is UTC, but each alert's `datahoracriacao` is Brasília time.
- Only alerts with `status` 1, open, are shown. They have no end time.

## CGE

`https://www.cgesp.org/v3/alagamentos.jsp?dataBusca=16/12/2026`

- It is an HTML page, one per day. The history is read from 1 January 2025.
- The page repeats its date, a total per district and a count of passable and impassable floods. All must match what we parsed. A dry day says "Não há registros".
- A bad date gets an empty page with an error text, not an error status.
- Floods have a start time and sometimes an end. **CGE never closes some of them**, so its "ativo" is trusted for 24 hours only. After that, the flood has no known end, and stays on the map until the end of the next day.
- A flood that began before midnight stays on its own day's page, and can be closed there the next day.
- Street names are abbreviated and sometimes misspelt, and riverside highways may be filed under a neighbouring district. There are no coordinates: see [placing floods](architecture.md#placing-floods).
- CGE answers through a cache. For today and yesterday, a copy older than 45 minutes counts as a failure. For earlier days, the copy must have been made after the day ended.
- The heaviest page we have seen has 68 KB. Pages over 3 MB, and floods over 5,000 characters, are refused, so a broken page can't hold up the other sources.
- We ask one page at a time.

## GeoSampa

- `mancha_inundacao_100`: areas estimated to flood in a rain that happens once in 100 years on average. There are 646,740 shapes in 41 river basins, not the whole city. Nothing is mapped south of latitude −23.84.
- Each page of that layer takes about 35 seconds. The map images it could draw itself are switched off, so we paint our own.
- The borders of the 32 subprefectures, used to tell apart streets with the same name.

## OpenStreetMap

Read through Overpass by `scripts/build-streets.ts`. Overpass answered 406 to curl's default headers; the script sends a generic `User-Agent`.
