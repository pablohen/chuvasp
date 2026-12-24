# Data sources

What we learned about each source. We found no public documentation for the feeds of SIBH, INMET, Cemaden and CGE, so this comes from their real responses in December 2026. They can change without notice, and the parsers fail rather than guess.

| Source          | Gives                    | Covers                                | Read                     |
| --------------- | ------------------------ | ------------------------------------- | ------------------------ |
| SIBH (SP Águas) | Rain and river levels    | State of São Paulo, and a bit beyond  | Every 15 min             |
| INMET           | Weather warnings         | Brazil; we keep the state             | Every 15 min             |
| Cemaden         | Flood, landslide alerts  | Brazil; we keep the state             | Every 15 min             |
| CGE             | Flooded streets          | City of São Paulo only                | Every 15 min             |
| GeoSampa        | Flood areas, borders     | City of São Paulo; areas only in part | By hand, with `scripts/` |
| IBGE            | Cities, regions, borders | State                                 | By hand, with `scripts/` |
| OpenStreetMap   | Street names and shapes  | City of São Paulo                     | By hand, with `scripts/` |
| CHIRPS v3       | Usual rain per month     | State, in cells of 0.05°              | By hand, with `scripts/` |
| OpenFreeMap     | The basemap              | World                                 | By the browser           |

Licences and credits are in the [README](../README.md#data-licences) and on `/about`. We found no published licence for the data read from SIBH, INMET, Cemaden and CGE.

## SIBH

`https://cth.daee.sp.gov.br/sibh/api/v2/measurements/now?station_type_id=2&hours=1`

- `station_type_id` is 2 for rain and 1 for river levels. `hours` sets the window: 1, 6 and 24 for rain; 1, 3 and 24 for levels.
- `value` is the window's total for rain, and its average for levels.
- **A station that sent nothing is absent from the list**, so the 24-hour list decides which stations exist, and one absent from a shorter window is "no data".
- Some stations report once a day (`measurement_gap`), so they say nothing about the last hour.
- **INMET's stations are stamped 3 hours early**: Brasília time marked as UTC. On 24 December 2026, none of the 37 was in the 3-hour window and 36 were in the 4-hour one. So their totals come from windows 3 hours longer, and their times are moved. This stops by itself if SIBH corrects the stamps. The station's 24-hour chart is moved the same way.
- Broken gauges send impossible totals. Above 200, 400 or 700 mm in 1, 6 or 24 hours counts as no data.
- Stations are kept by `cod_ibge`, the city they name. On 24 December 2026, 1,138 for rain and 681 for levels were in the state, but only 307 of the 645 cities had one for rain.
- A few stations have wrong coordinates: one was 254 km from its city. Those over 0.15° (about 16 km) outside their city's box are dropped. Dams on a border can rightly stand a little outside.
- **Levels have no common reference.** Most are centimetres from a local mark, many are centimetres above sea level (10,000 or more), and four of ANA's (33577, 33578, 33580 and 35760) send metres. ANA's other low values are whole centimetres, so a low value with decimals is the sign to look for. That is why the app shows a trend and never a flood level.
- The trend compares the last hour with the two before. A change of 10 cm or more is rising or falling, and one over 10 m is a broken sensor.
- The same sensor can be listed under two owners. Exact copies within 1 km are merged.
- `measurements?station_prefix_ids[]=…` gives one station's hours. It answers an unknown station with an empty list, not an error.

### Totals for a past day

- `hours` also takes decimals, up to 72. The window from a day's start minus the window from its end is that day's total: it matched the raw readings.
- A single 24-hour window read just after midnight is up to 1.2 mm off and misses late readings, so a day is read from 02:00.
- INMET's windows are 3 hours longer, for its stamps.
- `group_type=day` uses UTC days, so it isn't used.

### A day's readings

- SP Águas, SAISP and Sabesp usually send one every 10 minutes (144 a day). Cemaden, ANA and INMET send one an hour (24), and some send more in rain.
- `measurement_gap` is often wrong when it says an hour or more.
- So a station has a total only with at least 20 readings, at least 3 in each 6-hour quarter and, if it reports more than hourly, 80% of those its gap promises. INMET only needs the count.
- Late readings are rare. From 21:00 on 23 December 2026 to 01:00, Cemaden's and ANA's were missing, and still were 13 hours later.

### Which gauges speak for a flood

- `measurements?…&group_type=minute` with `start_date` and `end_date` gives raw readings, stamped UTC (`2026/12/17 04:00`), for at most 10 stations. A day takes 1 to 8 seconds, older ones up to 15.
- **Only SAISP, SP Águas and Sabesp gauges count.** Cemaden's and INMET's often read far under their neighbours: on 16 December 2026, 7 of 12 Cemaden gauges read under 20% of them.
- **A gauge can be stuck.** SAISP's 33702 sent 0.0 all of 1 February 2025 while most others had 13 to 86 mm. One under 10% of the others' median is dropped, when that median is at least 10 mm.
- SIBH's gap isn't trusted here either: a gauge needs a reading in each of the 3 hours, and 80% of those its usual spacing that day promises.
- CGE's start time looks like a report's: many floods share one, and much rain falls after it. So the period runs an hour past it.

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

## IBGE

- The cities come from `servicodados.ibge.gov.br/api/v1/localidades/estados/35/municipios`, and the borders from its `v3/malhas`, at the lowest quality, rounded to 3 decimals: they can be off by several hundred metres.
- No two cities in the state share a name, so a station's city name is enough to find its region.
- The panel's regions are IBGE's 11 intermediate ones. São Paulo's is split by its two immediate regions: São Paulo, exactly the 39 cities of Greater São Paulo, and Santos.

## CHIRPS

The usual rain is the 1991 to 2020 mean of each month, from [CHIRPS v3](https://data.chc.ucsb.edu/products/CHIRPS/v3.0) of the Climate Hazards Center, UC Santa Barbara (CC BY 4.0), which blends satellites and rain gauges. `scripts/build-normals.ts` averages it and divides it by the same project's factors for what gauges fail to catch. Credit it, and say that it was adjusted.

- It is an estimate. At 6 inland stations, the yearly total was within 8% of INMET's.
- **It is weak on the coast and in the Serra do Mar**, where rain changes within a few kilometres. A cell is `rough` when the yearly totals in the 5 × 5 cells around it spread by more than 22% of their mean.
- Judge a station by the cell at its own position. A city's middle can be smooth while its stations are not, as in Campos do Jordão.

## OpenStreetMap

Read through Overpass by `scripts/build-streets.ts`. Overpass answered 406 to curl's default headers; the script sends a generic `User-Agent`.
