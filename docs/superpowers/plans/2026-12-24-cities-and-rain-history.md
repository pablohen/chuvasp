# ChuvaSP City Pages and Rain History Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** A page for each of the state's 645 cities that search engines can read, the rain measured near each flood on a past day's page, and each month's rain beside what is usual.

**Architecture:** City pages are the first with a loader: the server puts the data in the HTML, and the browser refreshes it from `/api/cities/:slug`. Two new collectors run inside `/api/collect`: one stores each station's total per Brasília day and adds up the month; the other reads SIBH's raw readings around a past day's floods. The usual rain is a grid built once from CHIRPS v3 and shipped with the server.

**Tech Stack:** Unchanged. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-22-chuvasp-design.md` for the product's rules. It doesn't cover these three features: "Decisions" below is their spec.

## Global Constraints

Everything in `AGENTS.md` applies. In particular:

- Missing is not zero. A strange response is a failure. Never say a place is safe.
- Interface in Brazilian Portuguese; code and URLs in English. Store UTC, show `America/Sao_Paulo`.
- Payload changes stay backward compatible: new data goes in new **optional** fields. Never add a required field to a flood, or an id to `sources` in `/api/now`.
- "Perto de mim" never writes to the URL, and never leads to a city page.
- No Bun 1.5-only APIs in deployed code. Tests never call the real sources; fixtures are cut from real responses.
- A run has 60 seconds. No new request starts later than 25 s into it.
- Rain is never said to have fallen **on** a street or **in** a city: it was measured at a named station, at a stated distance.

## What the sources returned on 2026-12-24

| Finding                                                                                                                                                                                                                                                                              | Consequence                                                                                 |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| `measurements?…&group_type=minute` gives raw readings, stamped UTC ("2026/12/17 04:00"), for at most 10 stations a request. One day took 1–8 s, and older days up to 15 s                                                                                                            | Rain near floods: at most 2 requests at a time, one past day per run                        |
| `measurements/now?hours=N` accepts decimals and up to 72. The 26-hour window minus the 2-hour one matched the raw readings of 10 of 10 stations                                                                                                                                      | A station's exact total for a Brasília day, for the whole state, in two requests            |
| A single 24-hour window read 15 minutes after midnight is off by up to 1.2 mm, and misses late readings                                                                                                                                                                              | Subtract two windows, 2 h after midnight. Never add up the 15-minute snapshots              |
| SIBH stamps INMET's stations 3 hours early (`early` in `stations`)                                                                                                                                                                                                                   | They need windows 3 hours longer                                                            |
| `group_type=day` uses UTC days                                                                                                                                                                                                                                                       | Not used                                                                                    |
| 7 of the 12 CEMADEN gauges checked on 16 December read under 20% of their neighbours. With them, 17 of 65 flooded streets seemed to have had under 5 mm; without CEMADEN and INMET, 4                                                                                                | Only SAISP, SP ÁGUAS and SABESP gauges speak for a flood                                    |
| A SAISP gauge (33702) reported 0.0 all day on 2025-02-01 while most others had 13–86 mm                                                                                                                                                                                              | Every network needs a check against its neighbours                                          |
| Placed floods are 1.2 km from the nearest of those stations (median), 3 km at most                                                                                                                                                                                                   | Limit: 3 km                                                                                 |
| 13 of the 103 floods of 16 December start at exactly 09:00, and most of the rain there fell after it                                                                                                                                                                                 | The time looks like a report's, so the period shown includes an hour after it               |
| 335 cities have no rain station now; the nearest is 19 km from the city's middle (median), 51 km at most                                                                                                                                                                             | Their pages must name whose rain they show                                                  |
| All 645 city names give different slugs                                                                                                                                                                                                                                              | `/cities/:slug`                                                                             |
| CHIRPS v3 (UC Santa Barbara) is CC BY 4.0. Its Latin American monthly files accept range requests, one row per strip. The ready-made climatology (CHPclim2) names no licence                                                                                                         | Average CHIRPS v3 for 1991–2020 ourselves, with credit                                      |
| Its 30 Januaries, averaged over the state's 19,696 cells, differ from CHPclim2's by 4.7% on average and 14.7% at most (3 requests a file, 101 in all, 2 minutes)                                                                                                                     | What the research measured with CHPclim2 should hold; Task 3 measures it again for the year |
| Divided by the same project's gauge-undercatch factors, CHPclim2's yearly totals are off by 2.3% (median) at 16 inland gauges, but 12.8% at 8 on the coast and in the Serra do Mar. In Bertioga it gives 3,034 mm against 1,773 measured                                             | On the coast and in the hills, both numbers but no verdict                                  |
| Comparing each cell with the 5 × 5 around it, (max − min) / mean of the year's rain is 0.49–0.59 in Bertioga, Santos and Ubatuba, 0.23–0.25 in Registro, Cananéia and Caraguatatuba, and 0.04–0.17 in 7 inland cities and at Mirante de Santana. Iguape, on the flat coast, has 0.12 | `rough` when over 0.22. That is 506 of the 1,158 stations                                   |

## Decisions to check **(call)**

1. **Three separate releases, daily totals first.** Nothing can fill in past daily totals, so they count only from their release. Live before 1 January 2027, they make January the first whole month.
2. **City pages say "now", not "will".** They show the city's stations with 1, 6 and 24 hours, its rivers, its official warnings and, for São Paulo only, a link to its floods.
3. **A city without a rain station shows the three nearest**, each with its city and distance, under a sentence that says the city has none.
4. **The site's address is `https://chuvasp-five.vercel.app`**, in one constant and in `robots.txt`. A domain of your own would change both.
5. **Rain near a flood covers 2 hours before its start to 1 hour after**, always with the clock times: "Entre 8:31 e 11:31, choveu 50 mm na estação X, a 0,6 km."
6. **Only past days get it**, from two days ago back: CGE may still change yesterday's floods. One day per run, newest first.
7. **The month's rain is per station**, never averaged over the city, with how many days have data.
8. **"Acima", "abaixo" or "perto do usual" is said only of a whole past month**, with at most one day missing, away from the coast and hills, and at more than 25% **and** 20 mm of difference. During a month, the only verdict is that it has already passed the whole month's usual by that margin.
9. **A gauge that reads under 20% of its three nearest neighbours gets no verdict**, but "medição em dúvida".
10. **Failures of the two new collectors don't turn the run's answer into 502**, as with CGE's past days: they are retried, and logged. They are not in the map's data.

## Review Focus

1. A station that goes silent halfway through a day: its day is unknown, not low (Task 1).
2. A city page rendered while MongoDB is down: 503 and a page that says so, never cached (Task 5).
3. Hydration of a page that sat in the CDN for a minute: no mismatch, and the age counts on from the server's time (Task 5).
4. A flood just after midnight: its rain starts on the day before (Task 2).
5. The first days of a month, and a month that began before the release: "dados de 6 de 31 dias", no verdict (Task 8).

## Order

| Wave | Tasks, at the same time                                                                   | Release                                  |
| ---- | ----------------------------------------------------------------------------------------- | ---------------------------------------- |
| 1    | 1 Daily totals · 2 Rain near a flood, the rules · 3 Usual rain grid · 4 City data and API | After Task 1, alone                      |
| 2    | 5 City page · 6 Rain near a flood, stored and shown                                       | Task 6 alone; Task 5 waits for its links |
| 3    | 7 City index, sitemap and links · 8 The month on the city page                            | After Tasks 7 and 8                      |
| 4    | 9 Documents and the final check                                                           |                                          |

Tasks of one wave share no file. Each runs in its own worktree and branch. Tasks 1 and 6 both change `src/routes/api.collect.ts` and `src/api.test.ts`, which is why they are in different waves.

---

### Task 1: Each station's rain per day and per month

**Files:**

- Create: `src/features/month/days.ts`, `src/features/month/collect.server.ts`, both with tests, and `src/features/month/fixtures/`
- Modify: `src/routes/api.collect.ts`, `src/api.test.ts`

**Interfaces:**

- Consumes: `rainUrl(hours: number)`, `readWindow(raw, hours, schema)`, `StationSchema`, `INMET_EARLY_HOURS` (`rain/sibh.ts`); `StationDoc.early`; `fetchJson`; `dayOf`, `DAY_MS`, `HOUR_MS` (`floods/days.ts`); `distanceKm` (`rain/view.ts`)
- Produces:

```ts
// days.ts
export type DayTotal = { id: string; mm: number };
/** Hours from now back to the day's start and end, plus 2 minutes of margin. */
export function dayWindows(
  day: string,
  now: Date,
  early?: boolean,
): { long: number; short: number };
/** The stations with a trustworthy total for the day; the others are absent. */
export function parseDay(long: unknown, short: unknown): DayTotal[];
export type MonthTotal = {
  id: string;
  mm: number;
  days: number;
  suspect: boolean;
};
export function addUp(
  days: DayTotal[][],
  at: Map<string, { lat: number; lon: number }>,
): MonthTotal[];

// collect.server.ts
export type RainDayDoc = {
  _id: string /* "2026-12-24" */;
  at: Date;
  readings: DayTotal[];
};
export type RainMonthDoc = {
  _id: string /* "2026-12" */;
  at: Date;
  days: string[];
  stations: MonthTotal[];
};
export function collectRainDays(
  db: Db,
  now: Date,
  fetcher?: typeof fetch,
): Promise<{ ok: boolean; day: string | null }>;
```

- [ ] **Step 1: Failing tests for `days.ts`**

```ts
it("covers exactly one Brasília day", () => {
  const now = new Date("2026-12-25T05:00:00Z"); // 02:00
  const { long, short } = dayWindows("2026-12-24", now);
  expect(long).toBeCloseTo(26 + 2 / 60, 5);
  expect(short).toBeCloseTo(2 + 2 / 60, 5);
  expect(dayWindows("2026-12-24", now, true).long).toBeCloseTo(29 + 2 / 60, 5);
});
```

`parseDay`, one station each: 30 mm and 5 mm (`qtd` 156 and 12) gives 25; absent from the short window subtracts 0; `30.000000000000004 − 30` gives 0, never −0 or a tiny negative; fewer than 20 readings left (`qtd` 30 and 12), a negative `min_value` in either window, a `max_value` over 200, or a total over 700 leaves the station out; a response without `measurements` throws.

`addUp`: sums and counts days; a station missing on one day has `days: 1` of 2; `suspect` when its mean per day is under 20% of the median of its three nearest stations' and that median, times its own days, is at least 20 mm; a dry month among dry neighbours isn't suspect; fewer than three neighbours isn't suspect.

- [ ] **Step 2: Run them.** `bun test src/features/month` → FAIL, module not found.
- [ ] **Step 3: Implement `days.ts`.** `DaySchema = StationSchema.extend({ qtd: z.coerce.number(), min_value: z.number(), max_value: z.number() })`. The two minutes put both windows' start just before midnight, so the 00:00 reading counts in both and cancels out of the day that ended.
- [ ] **Step 4: Run them.** PASS.
- [ ] **Step 5: Failing tests for `collectRainDays`,** with `openTestDb`:
  - before 02:00 in Brasília it makes no request and returns `{ ok: true, day: null }`;
  - at 02:00 it asks for 4 windows and stores yesterday, taking stations marked `early` from the pair 3 hours longer;
  - it makes no request when the day is stored;
  - with yesterday stored and the day before missing, it reads that one, unless its windows would pass 72 hours;
  - a failed window stores nothing and returns `ok: false`; the next run tries again;
  - after storing, `rainMonths` has the month's sums, and running twice doesn't count a day twice;
  - the last day of a month goes to that month.
- [ ] **Step 6: Implement it.** One day per run, newest first. The month is always rebuilt from its `rainDays`, never added to.
- [ ] **Step 7: Add it to `/api/collect`** as `rainDays` in the body, outside `ok`. In `api.test.ts`, freeze the time used by the "every source works" case at noon in Brasília with yesterday stored, or serve the new windows.
- [ ] **Step 8: Check against the source, once.** With a throwaway database, collect yesterday for real, and compare 5 stations (one of INMET) with their `group_type=minute` readings from 00:00 to 23:59. Expected: equal to 0.1 mm. If decimals don't work as tested, stop and report.
- [ ] **Step 9: Run every check in `AGENTS.md`. Commit** `feat(month): store each station's rain per day`.

### Task 2: Rain near a flood, the rules

**Files:**

- Create: `src/features/floods/rain.ts`, `src/features/floods/rain.test.ts`, `src/features/floods/distance.ts`, `src/features/floods/fixtures/readings-2026-12-16.json` (3 stations, 09:00Z–15:00Z)
- Modify: `src/features/rain/near-me.ts` (its private `floodKm` moves to `distance.ts`, exported, unchanged)

**Interfaces:**

- Produces:

```ts
export type FloodRain = {
  station: string;
  km: number;
  from: string;
  to: string;
  mm: number;
};
export type Gauge = {
  id: string;
  name: string;
  owner: string;
  lat: number;
  lon: number;
};
export type Reading = { at: number; mm: number };
export const RAIN_BEFORE_MS = 2 * HOUR_MS;
export const RAIN_AFTER_MS = HOUR_MS;
export const readingsUrl: (ids: string[], from: Date, to: Date) => string; // group_type=minute
export function parseReadings(raw: unknown): Map<string, Reading[]>;
/** Up to three gauges within 3 km, nearest first; none for an unplaced flood. */
export function gaugesFor(
  flood: Flood,
  gauges: Gauge[],
): { gauge: Gauge; km: number }[];
/** Without the gauges stuck near zero among wet ones. */
export function trusted(
  readings: Map<string, Reading[]>,
): Map<string, Reading[]>;
export function rainNear(
  flood: Flood,
  near: { gauge: Gauge; km: number }[],
  readings: Map<string, Reading[]>,
): FloodRain | null;
```

- [ ] **Step 1: Failing tests**
  - `gaugesFor` ignores owners other than `SAISP`, `SP ÁGUAS` and `SABESP`, anything over 3 km, and a flood whose place is `none`;
  - `parseReadings` reads `"2026/12/17 04:00"` as UTC; a negative value or one over 200 drops that station; most rows malformed, or no `measurements`, throws;
  - `trusted` drops a gauge whose total is under 10% of the median of the others when that median is at least 10 mm, and drops none when fewer than 3 others exist;
  - `rainNear` sums readings after `startsAt − 2 h` up to and including `startsAt + 1 h`; a flood at 00:20 uses the day before's; a gauge without a reading in each of the 3 hours is skipped for the next one; no gauge left gives `null`; a real `0` gives `mm: 0`;
  - with the fixture, the flood on Rua Getulina gives the sum computed by hand from its rows.
- [ ] **Step 2: Run.** `bun test src/features/floods/rain.test.ts` → FAIL.
- [ ] **Step 3: Implement. Step 4: Run** it and `near-me.test.ts` → PASS.
- [ ] **Step 5: Commit** `feat(floods): work out the rain measured near a flood`.

### Task 3: The usual rain

**Files:**

- Create: `scripts/build-normals.ts`, `src/features/month/normals.generated.js` and `.d.ts` (`declare const normals: string`), `src/features/month/normals.server.ts`, `src/features/month/normals.test.ts`

**Interfaces:**

- Produces: `usualAt(at: { lat: number; lon: number }, month: number /* 1–12 */): { mm: number; rough: boolean } | null`

**Data:** `https://data.chc.ucsb.edu/products/CHIRPS/v3.0/monthly/latam/tifs/chirps-v3.0.YYYY.MM.tif`: 1720 × 1900 cells of 0.05°, corner at 120° W, 35° N, float32, LZW, one row per strip, no predictor. Window: 186 × 118 cells, west −53.3, north −19.6. Factors: `…/v3.0/diagnostics/legates-willmott_corrections/legates_corrfactor_0.5Deg.90N90S.MM.tif`, 720 × 360, float32, uncompressed.

- [ ] **Step 1: Write the script.** For each of the 360 files: 8 bytes for the directory's offset, the directory, then the window's rows. One request at a time with a pause, waiting longer after a 429, and each month's window kept in `.cache/normals/` so it can resume. Average the 30 years, divide by the factor of the same place, round to whole mm. It fails on any other layout, on a missing year, or when a land cell has no data in some years only. Output: base64 of an `Int16Array` (−1 for the sea), about 0.7 MB. `rough` isn't stored: `usualAt` computes it.
- [ ] **Step 2: Run it.** About 1,100 requests: about 25 minutes, once. Expected: 12 × 21,948 values.
- [ ] **Step 3: Failing tests**
  - against INMET's published 1991–2020 normals, the year's total is within 15% at Franca (1,650.7), São Carlos (1,492.3), Mirante de Santana (1,658.3), Catanduva (1,211.6), São Simão (1,374.7) and Votuporanga (1,317.1);
  - January is wetter than July at all six;
  - `rough` is true in Bertioga, Santos, Ubatuba, Caraguatatuba and Campos do Jordão, false in Campinas, Franca, Votuporanga, São Carlos and at Mirante;
  - a point in a sea cell beside land uses the nearest land cell among its 8 neighbours; far at sea gives `null`.
- [ ] **Step 4: Implement `usualAt`:** the cell that holds the point; `rough` when (max − min) / mean of the yearly totals of the 5 × 5 land cells around it is over `0.22`.
- [ ] **Step 5: Run** → PASS. If a station misses the 15%, report the numbers; don't widen the limit.
- [ ] **Step 6: Commit** `feat(month): add the usual rain for each month`.

### Task 4: City data and its API

**Files:**

- Create: `src/lib/site.ts`, `src/features/city/schemas.ts`, `src/features/city/view.ts`, `src/features/city/city.server.ts`, `src/routes/api.cities.$slug.ts`, tests beside them
- Modify: `src/features/area/cities.ts`, `src/features/search/match.ts` (use `middleOf`)

**Interfaces:**

- Produces:

```ts
// lib/site.ts
export const SITE_URL = "https://chuvasp-five.vercel.app";
// area/cities.ts
export const citySlug: (name: string) => string; // "Santa Bárbara d'Oeste" → "santa-barbara-doeste"
export const cityBySlug: (slug: string) => City | undefined;
export const middleOf: (city: City) => { lat: number; lon: number };
// city/schemas.ts: every part that `NowResponse` has as optional is optional here
export type CityResponse = Pick<
  NowResponse,
  "generatedAt" | "snapshotAt" | "sources" | "levels" | "warnings"
> & {
  stations: Station[];
  /** Only for a city without a station: the three nearest, from its middle. */
  nearest: { station: Station; km: number }[];
};
// city/view.ts and city/city.server.ts
export function cityView(now: NowResponse, city: City): CityResponse;
export function loadCity(db: Db, city: City, now: Date): Promise<CityResponse>;
```

- [ ] **Step 1: Failing tests**
  - 645 different slugs; `cityBySlug("sao-paulo")?.code` is `"3550308"`; `"São-Paulo"` and `"SAO-PAULO"` find nothing;
  - `cityView` keeps only the city's stations, rivers and warnings, each warning with only this city in `cities`; `statewide` and both statuses stay; a silent station stays, with `null`;
  - `nearest` is empty when the city has a station, even a silent one, and has 3 sorted by distance when it has none;
  - without `levels` or `warnings` in the input, they are absent, not empty.
- [ ] **Step 2: Run** → FAIL. **Step 3: Implement.** `loadCity` is `cityView(await buildNow(db, now, "state"), city)`.
- [ ] **Step 4: The route,** after `api.floods.$day.ts`: 400 for a query, 404 for an unknown slug, 503 when the database fails, all `no-store`; otherwise `public, max-age=60, s-maxage=60`. Test each, as in `floods/route.test.ts`.
- [ ] **Step 5: Run every check. Commit** `feat(city): add each city's data and its API`.

### Task 5: The city page

**Files:**

- Create: `src/routes/cities.$slug.tsx`, `src/features/city/load.ts`, `src/features/city/use-city.ts`, `src/features/city/text.ts`, `src/features/city/components/CityPage.tsx`, tests beside them
- Modify: `src/lib/page-head.ts` (optional third argument `path`, for the canonical link), `src/lib/query-client.ts` (its comment), `src/features/warnings/components/WarningList.tsx` (export the row's content as `WarningContent`, without the button), `src/pages.test.tsx`

**Interfaces:**

- Consumes: Task 4's functions; `rainNote`, `formatAgo`, `shortName`, `rainOf`; `trendText`, `levelsProblem`, `NO_RISK_JUDGEMENT`; `sortWarnings`, `sourceProblems(warnings, nowMs, city.region)`; `NO_FLOOD_DATA`
- Produces: `CityPage({ city, data, error, onRetry, nowMs })`, and `loadCityPage(slug): Promise<CityResponse | null>`

- [ ] **Step 1: Failing tests for the page's words** (`renderToStaticMarkup`):

| Case                                                | The page says                                                                                     | It never says       |
| --------------------------------------------------- | ------------------------------------------------------------------------------------------------- | ------------------- |
| Station with 0                                      | "0 mm"                                                                                            | "Sem dados"         |
| Station silent for 1 h                              | "Sem dados"                                                                                       | "0 mm", "Sem chuva" |
| No station                                          | "Nenhuma estação de chuva em Adamantina. Estas são as mais próximas:" with each city and "a N km" | "Sem chuva"         |
| Old snapshot                                        | `rainNote`'s text                                                                                 |                     |
| `snapshotAt: null`                                  | "Os dados ainda não foram coletados."                                                             | "Sem chuva"         |
| No warning, both sources read, `statewide`          | "Nenhum aviso de chuva ou deslizamento em vigor para Campinas."                                   |                     |
| No warning, a source failing or `statewide` missing | `sourceProblems`' text                                                                            | "Nenhum aviso"      |
| No river station                                    | "Nenhuma estação de nível de rio em Campinas."                                                    |                     |
| River station                                       | its trend and `NO_RISK_JUDGEMENT`                                                                 |                     |
| São Paulo                                           | a link to `/floods`                                                                               | `NO_FLOOD_DATA`     |
| Osasco, or any other                                | `NO_FLOOD_DATA`                                                                                   |                     |

- [ ] **Step 2: Run** → FAIL. **Step 3: Implement `CityPage`** in `ContentPage maxWidth={1320}` with the other pages' spacing: `Stack gap="xl"` between sections, `gap="xs"` under the title. Title "Chuva em Campinas", then "Região de Campinas" or the region's own phrase. The three windows are columns of one table, which must not scroll sideways at 375 px.
- [ ] **Step 4: The route.** `beforeLoad`: an unknown slug is `notFound()`; one that matches after `citySlug` redirects to it with 308. `loadCityPage` is a `createIsomorphicFn`: the server imports `city.server.ts` lazily and, when the database fails, sets status 503 and returns `null`; the browser fetches the API and validates it. `headers`: `public, max-age=0, s-maxage=60, stale-while-revalidate=60`, and `no-store` without data. The title and description never hold rain values: search results keep old text.
- [ ] **Step 5: Time.** `nowMs` starts as `Date.parse(data.generatedAt)` and moves only after mount. The reading's absolute time is printed beside its age. `useCity` starts from the loader's data and refreshes every 60 s while visible.
- [ ] **Step 6: Route tests** in `pages.test.tsx`: `/cities/campinas` has its `<h1>` and canonical link; `/cities/nada` is not found; `/cities/Campinas` redirects.
- [ ] **Step 7: In the browser, against the build:** `/cities/campinas`, `/cities/adamantina`, `/cities/sao-paulo`, at 375 px and 1,280 px, light and dark, with the console open: no hydration error. `curl` shows the stations in the HTML. With MongoDB stopped: status 503, `no-store`, a page with "Tentar de novo".
- [ ] **Step 8: Commit** `feat(city): add a page for each city`.

### Task 6: Rain near a flood, stored and shown

**Files:**

- Create: `src/features/floods/rain.server.ts`, `src/features/floods/rain.server.test.ts`
- Modify: `src/lib/fetch-json.server.ts` (`fetchJson` gains `attempts: 1 | 2 = 2`, as `fetchText` has), `src/routes/api.collect.ts`, `src/api.test.ts`, `src/features/floods/history-schemas.ts`, `src/features/floods/history.server.ts`, `src/features/floods/text.ts`, `src/features/floods/components/FloodRow.tsx`, `src/features/floods/components/FloodDay.tsx`

**Interfaces:**

- Consumes: Task 2's functions; `isUnsettled`, `readEarly`
- Produces:

```ts
export const RAIN_VERSION = 1;
export type FloodRainDoc = {
  _id: string; // the day
  /** `floodDays.readAt` when it was worked out; another value means redo. */
  floodsReadAt: Date | null;
  version: number;
  failedAt: Date | null;
  items: Record<string, FloodRain>; // by flood id
};
export function collectFloodRain(
  db: Db,
  now: Date,
  fetcher?: typeof fetch,
): Promise<{ ok: boolean; day: string | null }>;
// history-schemas.ts, on FloodDayResponseSchema
rain: z.record(z.string(), FloodRainSchema).optional();
// text.ts
export function floodRainText(
  rain: FloodRain,
  precision: "intersection" | "street",
): string;
```

- [ ] **Step 1: Failing collector tests**
  - it takes the newest day with floods that is settled, read after it ended, and has no rain for that `readAt` and version;
  - today and yesterday are never read;
  - it asks for the gauges of all the day's floods, 10 a request and 2 at a time, from 2 h before the day to 1 h after it;
  - a day whose floods have no place is stored without a request;
  - one failed request stores no rain and sets `failedAt`; that day waits 24 hours, and the next day in line is read;
  - when 25 s have passed, no request starts and the day counts as failed;
  - it reads the day again after its floods were read again, or `RAIN_VERSION` went up.
- [ ] **Step 2: Implement** with `fetchJson(…, 1)`. `loadFloodDay` adds `rain` only when the document matches `readAt`.
- [ ] **Step 3: Failing text tests:** "Entre 8:31 e 11:31, choveu 50 mm na estação Córrego Itaquera, a 0,6 km."; for a `street`, "a 0,6 km ou mais"; for 0, "Entre 8:31 e 11:31, a estação Córrego Itaquera, a 0,6 km, não registrou chuva."
- [ ] **Step 4: Show it** in `FloodRow` through a new optional prop `rain?: string`. Above the list, when any flood has it: "Chuva medida na estação mais próxima, não na rua." Nothing is said for floods without it, except on a settled day without `rain`: "A chuva deste dia ainda não foi consultada."
- [ ] **Step 5: Run once for real** against a throwaway database holding 2026-12-16's floods. Expected: at least 55 of its 65 placed floods with rain, under 45 s. Compare 3 by hand.
- [ ] **Step 6: Run every check, look at `/floods/2026-12-16` in the browser. Commit** `feat(floods): show the rain measured near past floods`.

### Task 7: Index, sitemap and links

**Files:**

- Create: `src/routes/cities.index.tsx`, `src/routes/sitemap[.]xml.ts`, tests in `src/pages.test.tsx` and `src/sitemap.test.ts`
- Modify: `public/robots.txt`, `src/lib/content-page.tsx`, `src/features/rain/components/RainPanel.tsx` and `RainView.tsx`

- [ ] **Step 1: Failing tests:** `/cities` has 645 links under the regions' names, from A to Z; `/sitemap.xml` is XML with 649 absolute addresses (the 645 cities, `/`, `/cities`, `/floods` and `/about`); `robots.txt` names it and starts its address with `SITE_URL`.
- [ ] **Step 2: Implement.** The sitemap is cached for a day.
- [ ] **Step 3: Links.** The footer of `ContentPage` gets "Chuva por município". On the map, a city chosen in the search shows "Ver a página de Campinas", with `preload={false}`: otherwise only hovering would tell the server which city it is. Test that an open "Perto de mim" shows no city link. The header stays as it is: a third link doesn't fit at 375 px.
- [ ] **Step 4: Run every check. Commit** `feat(city): list the cities for people and search engines`.

### Task 8: The month on the city page

**Files:**

- Create: `src/features/month/load.server.ts`, `src/features/month/text.ts`, `src/features/city/components/CityMonth.tsx`, tests beside them
- Modify: `src/features/city/schemas.ts`, `src/features/city/city.server.ts`, `src/features/city/components/CityPage.tsx`, `src/routes/about.tsx`, `README.md` (credit)

**Interfaces:**

- Consumes: `RainMonthDoc` (Task 1), `usualAt` (Task 3)
- Produces, as an optional field of `CityResponse`:

```ts
months?: {
  month: string; // "2027-01"
  /** Days of the month that are over. */
  elapsed: number;
  length: number;
  stations: { id: string; mm: number; days: number; usual: number | null; rough: boolean; suspect: boolean }[];
}[]; // this month, then the last one
export type Verdict = "passed" | "above" | "below" | "near" | null;
export function verdictOf(station, month): Verdict;
```

- [ ] **Step 1: Failing tests for `verdictOf`,** usual 200:

| Month                                  | mm  | Days | Verdict                              |
| -------------------------------------- | --- | ---- | ------------------------------------ |
| This one, 14 of 31 over                | 251 | 14   | `passed`                             |
| This one                               | 240 | 14   | `null`                               |
| This one                               | 251 | 9    | `passed`: missing days only add rain |
| The last one, 31 days                  | 251 | 30   | `above`                              |
| The last one                           | 149 | 31   | `below`                              |
| The last one                           | 149 | 29   | `null`                               |
| The last one                           | 220 | 31   | `near`                               |
| The last one, usual 30                 | 45  | 31   | `near`: 50% more, but only 15 mm     |
| Any, `rough` or `suspect`, or no usual | 500 | 31   | `null`                               |

- [ ] **Step 2: Implement it, then `loadMonths(db, stations, now)`.** The last month is left out when under 90% of its days have data at every station. Without any stored day, `months` is absent, and the page has no such section.
- [ ] **Step 3: Failing text tests:** "Janeiro até ontem: 96 mm, com dados de 14 de 14 dias. Usual para o mês inteiro: 240 mm."; `passed`: "Já choveu mais que o usual do mês inteiro."; `suspect`: "Medição em dúvida: as estações vizinhas registraram muito mais chuva."; and always under the table: "Usual: média estimada de 1991 a 2020, a partir de satélites e pluviômetros. Pode diferir da chuva de cada bairro, sobretudo no litoral e na serra."
- [ ] **Step 4: Show it** for the city's stations, or for the nearest ones when it has none, under the same names and distances.
- [ ] **Step 5: Credit** "CHIRPS v3, Climate Hazards Center, UC Santa Barbara (CC BY 4.0)" on `/about` and in the README's licences, and say that the data was averaged and adjusted. The privacy section of `/about` also says that opening a city's page sends that city to the server, as with any page. (Here, so that Task 7 doesn't edit the same file.)
- [ ] **Step 6: Run every check, look at 3 cities in the browser with a stored month. Commit** `feat(city): compare the month's rain with the usual`.

### Task 9: Documents and the final check

- [ ] **Step 1:** `docs/architecture.md` (collectors, `rainDays`, `rainMonths`, `floodRain`, the new routes, the first page with a loader), `docs/data-sources.md` (the findings above, and CHIRPS), `docs/operations.md` (rebuilding the grid, what to do when the address changes), `AGENTS.md` (gauges that may speak for a flood, `RAIN_VERSION`, no verdict where `rough` or `suspect`, city links and "Perto de mim").
- [ ] **Step 2:** Every check in `AGENTS.md`, then a review of the whole branch with "Review Focus" in hand.
- [ ] **Step 3, after each release:** the collection's time in Vercel's logs stays under 45 s; `/cities/campinas` answers from the CDN on the second request; the first stored day matches SIBH at 3 stations.
