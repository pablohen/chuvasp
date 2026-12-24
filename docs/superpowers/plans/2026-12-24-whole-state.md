# ChuvaSP Whole State Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Show rain, river levels and official warnings for all 645 cities of São Paulo state, with a region filter for the lists.

**Architecture:** The collectors already download the whole state and drop most of it; they now keep it. New tabs ask for `GET /api/now?area=state`; plain `/api/now` keeps answering with the 39 cities for tabs opened before this release. The map draws every station. A region, chosen in the panel or taken from "Perto de mim", limits the lists and the warnings.

**Tech Stack:** Unchanged. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-22-chuvasp-design.md`. This plan replaces its "Area covered" section; everything else there still holds.

## Global Constraints

Everything in `AGENTS.md` applies. In particular:

- Missing is not zero. A city without a station has no data, never "no rain".
- Never suggest an all-clear. A list limited to a region says so, and says what it leaves out.
- **The visitor's position never leaves the browser, and neither does their region or city.** "Perto de mim" must not write to the URL: the server receives it.
- Payloads stay backward compatible. Never add an id to `sources`.
- Data refreshes never move the map.
- Floods and estimated flood areas still cover only the city of São Paulo.
- Interface in Brazilian Portuguese; code and URLs in English. Region slugs are proper names.
- No Bun 1.5-only APIs in deployed code. Tests never call the real sources.

## What the sources returned on 2026-12-24

The whole state was also run once in a scratch copy, with real data.

| Finding                                                                                                                                                                                               | Consequence                                                                                                   |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------- |
| SIBH's responses already hold the state: 1,138 rain stations (405 shown today) and 681 level stations, 661 after merging duplicates (225 today)                                                       | No new requests. The run took 1.5 s locally                                                                   |
| `/api/now` grows from 133 KB to 372 KB, or 21 KB to 64 KB compressed                                                                                                                                  | Poll every 3 minutes instead of 1, which keeps the hourly traffic about the same                              |
| A snapshot takes 56 KB, so 7 days take about 38 MB                                                                                                                                                    | Fits the free database                                                                                        |
| 307 of 645 cities have a rain station. Around São José do Rio Preto, 87 of 100 have none. The middle of a city is 11 km from the nearest station (median), over 15 km for 248 cities, and up to 51 km | Say how far the nearest station is, and when that is too far to tell                                          |
| IBGE's 11 intermediate regions cover every city once. Its São Paulo region is exactly today's 39 cities plus the 11 of the immediate region of Santos                                                 | 12 regions, with today's area as one of them. Piracicaba is in the Campinas region                            |
| City names are unique in the state                                                                                                                                                                    | Stations need no new field: the name gives the city                                                           |
| Some stations are far from the city they name: one is 254 km away, in Paraná. A box around each city plus 0.15° drops 3 rain and 4 level stations                                                     | Replaces the single box. One of the 4, in São Bernardo do Campo (14949), is on today's map in the wrong place |
| 361 level values are 10,000 or more. Those from 10,000 to 50,000 fit altitudes in centimetres (Ilha Solteira: 32,613, or 326 m)                                                                       | Centimetres are known from 10,000 up, not only from 50,000                                                    |
| Four ANA stations send metres: 33578 and 33580, already listed, and 33577 (1.07) and 35760 (0.80). ANA's other low values are whole centimetres                                                       | Add the two to `IN_METRES`                                                                                    |
| INMET had a storm warning for 428 cities and a hidden heat wave for 496. Cemaden had none in the state                                                                                                | Warnings need names for regions, and one warning can touch many                                               |
| The state's city borders take 203 KB, 53 KB compressed. A table of names, regions and boxes takes 44 KB, 13 KB compressed                                                                             | Load the borders only when needed                                                                             |
| With every station drawn at state zoom, rain stays readable, since the wettest is on top. River icons crowd                                                                                           | No grouping of stations. Smaller marks when zoomed out                                                        |

INMET refused one of three requests. That is already handled as a failure.

## Decisions to check **(call)**

1. **The map still opens on Greater São Paulo**, and old links still work. Other regions are chosen in the panel, by search, or with "Perto de mim". The choice is in the URL (`?region=campinas`), so it can be bookmarked, but isn't remembered otherwise.
2. **The regions are IBGE's**, except that its São Paulo region is split into "Grande São Paulo" and "Santos". There is also "Todo o estado".
3. **Stations aren't grouped**, unlike what was suggested in chat. The trial run showed no need, and a group would hide silent stations.
4. **The map draws all stations whatever the region.** Only the lists and warnings are filtered.
5. **Outside Greater São Paulo, the flood list is replaced by one sentence** saying there is no flood data there.
6. **Over 15 km from the nearest station, "Perto de mim" says the rain there may differ.**
7. **Polling goes from 1 to 3 minutes.** Data is collected every 15.

## Review Focus

1. **A visitor in Bauru, with the panel on Greater São Paulo, taps "Perto de mim" during a storm warning for Bauru.** They see that warning. (Task 5)
2. **There are warnings elsewhere, none in the chosen region.** The panel says none here, and how many elsewhere. (Task 4)
3. **A tab opened before the release polls after it.** It shows the 39 cities, and no raw city codes in the warnings. (Task 3)
4. **Someone searches for a city without a station.** The panel says there is none and which is nearest, never "Sem chuva". (Task 6)
5. **Someone in Campinas looks for floods.** Nothing suggests that there are none. (Tasks 5 and 6)

## Files and parallel work

Task 1 first. Then 2, 3 and 4 can run at the same time. Then 5, then 6 and 7 in that order, since both edit `RainView.tsx`. Task 8 last. **Tasks 2 and 3 must be released together**, or open tabs would get the whole state.

| Task | Files                                                                                                                      |
| ---- | -------------------------------------------------------------------------------------------------------------------------- |
| 1    | `scripts/build-cities.ts`; `src/features/area/`: `cities.json`, `city-shapes.json`, `cities.ts`, `regions.ts`, `shapes.ts` |
| 2    | `rain/sibh.ts`, `levels/parse.ts`, `levels/units.ts`, `warnings/parsed.ts`, `inmet.ts`, `cemaden.ts`                       |
| 3    | `rain/now.server.ts`, `routes/api.now.ts`, `rain/use-now.ts`                                                               |
| 4    | `area/scope.ts`, `warnings/text.ts`, `warnings/components/WarningList.tsx`, `rain/schemas.ts` (`RainSearchSchema`)         |
| 5    | `rain/near-me.ts`, `rain/components/NearMe.tsx`, `RainView.tsx`                                                            |
| 6    | `RainPanel.tsx`, `RainView.tsx`, `search/match.ts`, `area/components/RegionSelect.tsx`                                     |
| 7    | `RainMap.tsx`, `map-layers.ts`                                                                                             |
| 8    | Routes `__root.tsx`, `about.tsx`; `README.md`, `AGENTS.md`, `docs/`                                                        |

Paths without a folder are in `src/features/`; components without one are in `src/features/rain/components/`. `rain/metro.ts`, `metro-cities.json` and `metro-outline.json` are deleted when nothing uses them (Task 7).

---

### Task 1: Cities, regions and borders

**Interfaces — produces:**

```ts
// regions.ts
export const REGIONS: readonly { slug: string; name: string }[]; // 12, in the panel's order
export type RegionSlug = "grande-sao-paulo" | "santos" | "campinas" | "sao-jose-dos-campos"
  | "sorocaba" | "ribeirao-preto" | "araraquara" | "bauru" | "marilia"
  | "sao-jose-do-rio-preto" | "aracatuba" | "presidente-prudente";
export type Scope = RegionSlug | "state";
export const DEFAULT_SCOPE = "grande-sao-paulo";
export type Bounds = [west: number, south: number, east: number, north: number];
export function scopeName(scope: Scope): string;   // "Grande São Paulo", "Campinas", "Todo o estado"
export function scopeBounds(scope: Scope): Bounds;

// cities.ts
export type City = { code: string; name: string; region: RegionSlug; bounds: Bounds };
export const CITIES: ReadonlyMap<string, City>;    // by IBGE code
export function cityNamed(name: string): City | undefined;
export function isNearCity(code: string, at: { lat: number; lon: number }): boolean; // its box plus 0.15°
export const isMetro = (code: string): boolean;    // region "grande-sao-paulo"

// shapes.ts: imports city-shapes.json with import(), never statically
export type CityShapes = Record<string, [number, number][][]>;
export function loadCityShapes(): Promise<CityShapes>; // a failed load is tried again next time
export function cityAt(shapes: CityShapes, at: { lat: number; lon: number }): string | null;
```

- [ ] **Step 1:** Write `scripts/build-cities.ts`, following `build-flood-areas.ts` (files kept in `.cache/cities/`, generic `User-Agent`). It reads `https://servicodados.ibge.gov.br/api/v1/localidades/estados/35/municipios` and `https://servicodados.ibge.gov.br/api/v3/malhas/estados/35?intrarregiao=municipio&qualidade=minima&formato=application/vnd.geo+json`. Regions come from `regiao-imediata.regiao-intermediaria.nome`; inside "São Paulo", from `regiao-imediata.nome`. Borders are rounded to 3 decimals, boxes outwards to 2. It fails unless there are 645 cities, all with a unique name and a shape. Run it.
- [ ] **Step 2:** Write the failing tests in `cities.test.ts`, `regions.test.ts` and `shapes.test.ts`:
  - 645 cities; the 39 codes in `METRO_CITIES` are exactly those with `isMetro`; Santos has 11 cities, Campinas 87, Araraquara 26.
  - Campinas (`3509502`) and Piracicaba (`3538709`) are in `campinas`; Santos (`3548500`) is in `santos`.
  - `cityNamed("São Paulo")?.code` is `"3550308"`; `cityNamed("Curitiba")` is `undefined`.
  - `isNearCity("3548708", { lat: -23.3639, lon: -46.4678 })` is false (station 14949); `isNearCity("3550308", { lat: -23.55, lon: -46.63 })` is true; an unknown code gives false.
  - Every city's box is inside its region's bounds, and those inside the state's.
  - `cityAt` gives `"3509502"` for −22.906, −47.061, `"3506003"` for Bauru (−22.315, −49.061), and null for Rio de Janeiro (−22.9, −43.2) and for the sea (−24.5, −45.5).
- [ ] **Step 3:** Run `bun test src/features/area`. Expected: FAIL, modules not found.
- [ ] **Step 4:** Implement. `cityAt` checks a city's box, then casts a ray, as `inMetro` does in `near-me.ts`.
- [ ] **Step 5:** Run the tests. Expected: PASS. Commit: `feat(area): add the state's cities, regions and borders`.

### Task 2: Keep the whole state

**Interfaces — consumes:** `CITIES`, `isNearCity`. **Produces:** the same exports as today, now for the state; `metroOnly` becomes `stateOnly(codes: string[]): string[]`.

- [ ] **Step 1:** Save cut-down real responses as fixtures: rain (1, 6 and 24 h) and levels (1, 3 and 24 h) with stations from Campinas, Piracicaba, Ilha Solteira (277), 33577, 35760, 14949, 35768 and one outside the state; INMET with its warning 28958.
- [ ] **Step 2:** Write the failing tests:
  - `parseRain` keeps Campinas and Piracicaba with those city names, and drops the station outside the state.
  - `parseLevels` drops 14949 and 35768, whose position is wrong.
  - 33577 and 35760 have `trend: null` and `changeCm: null`.
  - A level value of 32,613 gives `changeCm` a number; one of 9,999 gives null, with its trend kept.
  - `parseInmet` keeps 428 cities for warning 28958, and still hides the heat wave.
  - `parseCemaden` keeps an open alert for Campinas and drops one for Camanducaia, in Minas Gerais (`3110509`).
  - A window with no station in the state still throws, now with `no stations in the state`.
- [ ] **Step 3:** Run `bun test src/features/rain/sibh.test.ts src/features/levels src/features/warnings`. Expected: the new tests FAIL.
- [ ] **Step 4:** Replace `METRO_CITIES.has` and `inBox` with `CITIES.has` and `isNearCity`. In `isAboveSea`, the range becomes 10,000 to 200,000. Add the two ids to `IN_METRES`, and state the evidence in its comment.
- [ ] **Step 5:** Run the tests. Expected: PASS. Commit: `feat(rain): collect the whole state`.

### Task 3: The API, for new and old tabs

**Interfaces — produces:**

```ts
export type NowArea = "metro" | "state";
export function buildNow(
  db: Db,
  now: Date,
  area: NowArea,
): Promise<NowResponse>;
```

`NowResponseSchema` doesn't change.

- [ ] **Step 1:** Write the failing tests in `now.server.test.ts` and a new `rain/now-route.test.ts`, with stations in Osasco and Campinas, a level station in Piracicaba, a warning for both areas and a Cemaden alert for Campinas only:
  - `"state"` returns everything.
  - `"metro"` returns only Osasco's station, no level station, the shared warning with metro codes only, and not the Cemaden alert. Its source statuses are the same.
  - `GET /api/now` answers as `"metro"`, `?area=state` as `"state"`, and any other value as `"metro"`.
  - `Cache-Control` is the same for both.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Implement the filter in `buildNow` with `cityNamed(station.city)` and `isMetro`, with a comment that it's for tabs opened before 2026-12-24's release. In `use-now.ts`, request `/api/now?area=state` and set `REFRESH_MS` to 180,000.
- [ ] **Step 4:** Run the tests. Expected: PASS. Commit: `feat(api): serve the whole state to new tabs`.

### Task 4: Scopes and warning texts

**Interfaces — consumes:** Task 1. **Produces:**

```ts
// scope.ts
export function inScope(cityName: string, scope: Scope): boolean;
/** The warnings touching the scope, their cities cut to it, and how many others there are. */
export function warningsIn(
  items: Warning[],
  scope: Scope,
): { here: Warning[]; elsewhere: Warning[] };

// warnings/text.ts
export function areaText(cities: string[], scope: Scope): string;
export function noneText(scope: Scope): string;
export function elsewhereText(
  warnings: Warning[],
  nowMs: number,
): string | null; // in force only
```

`RainSearchSchema` gains `region: z.enum([...slugs, "state"]).optional().catch(undefined)`. `DEFAULT_SCOPE` stays out of the URL.

- [ ] **Step 1:** Write the failing tests:
  - All 87 cities of Campinas in scope `campinas` read "Toda a região de Campinas"; all 39 read "Toda a Grande São Paulo"; all 645 in `state` read "Todo o estado de São Paulo".
  - Up to 3 cities are named; 4 read "4 municípios"; an unknown code is never shown.
  - `noneText("campinas")` is "Nenhum aviso de chuva ou deslizamento em vigor para a região de Campinas."; for the default scope it ends "para a Grande São Paulo."; for `state`, "para o estado de São Paulo."
  - `elsewhereText` gives "1 aviso em vigor em outras regiões do estado." and "3 avisos em vigor em outras regiões do estado."; null for none, and upcoming ones don't count.
  - `WarningList` in scope `campinas`, with a warning for Bauru only, shows `noneText` and `elsewhereText`. With one source failing, it shows the problem and not `noneText`.
  - A chosen warning outside the scope stays listed, with all its cities.
  - `?region=campinas` parses; `?region=xyz` falls back to undefined.
- [ ] **Step 2:** Run `bun test src/features/area src/features/warnings src/features/rain/schemas.test.ts`. Expected: FAIL.
- [ ] **Step 3:** Implement. `WarningList` takes `scope` and does its own filtering, so that no caller can drop the "elsewhere" line. That line is a button that sets the scope to `state`, through `onScope: (scope: Scope) => void`.
- [ ] **Step 4:** Run the tests. Expected: PASS. Commit: `feat(warnings): limit warnings to a region and count the others`.

### Task 5: "Perto de mim" anywhere in the state

**Interfaces — produces:**

```ts
export function resolveNearMe(
  position: Position,
  stations: Station[],
  shapes: CityShapes | null,
  floods?: Flood[],
  nowMs?: number,
): NearMeResult;
// The "ok" result gains:
//   city: string | null;    IBGE code; null on the border or without shapes
//   scope: Scope;           the city's region; "state" when city is null
//   far: boolean;           the nearest station is over 15 km away
```

- [ ] **Step 1:** Write the failing tests:
  - Campinas gives `city: "3509502"`, `scope: "campinas"`.
  - Rio de Janeiro, with shapes, gives the message "Você parece estar fora do estado de São Paulo."; without shapes, it's "ok" with `scope: "state"`.
  - Within 2 km of a station, someone just outside the border is "ok".
  - 15.1 km from the nearest station gives `far: true`; 14.9 km gives false.
  - `NearMe` with `far` shows, before the stations: "A estação mais próxima está a 23 km. Onde você está, a chuva pode ser outra." It is in the spoken summary too.
  - Outside Greater São Paulo, `NearMe` shows no flood list and no "none" text, but: "Alagamentos: só há dados da cidade de São Paulo. Aqui, não se sabe."
  - The line to the warnings counts only those for the visitor's city, or for the whole state when `city` is null.
- [ ] **Step 2:** Run `bun test src/features/rain`. Expected: FAIL.
- [ ] **Step 3:** Implement. `NearMe` calls `loadCityShapes()` when the button is pressed, along with the position request; if it fails, it goes on with null. In `RainView`, while near-me results are open, the panel's scope is `result.scope`, **kept in state and never written to the URL**. Closing the results restores the URL's scope; choosing a region by hand closes them. Pass `warningsLine` only the warnings for the visitor's city.
- [ ] **Step 4:** Add a test that renders `RainView`'s scope logic (extract it as `panelScope(search, nearMe): Scope`) and asserts that near me yields no search patch.
- [ ] **Step 5:** Run the tests. Expected: PASS. Commit: `feat(rain): find what is near anywhere in the state`.

### Task 6: Region in the panel, and search

**Interfaces — produces:** `RegionSelect({ scope, onScope }: { scope: Scope; onScope: (scope: Scope) => void })`; `cityNote(code: string, stations: Station[]): string | null` in `search/match.ts`.

- [ ] **Step 1:** Write the failing tests:
  - `matchItems` finds the city for "piracicaba", and "ribeirao pr" gives Ribeirão Preto first.
  - `cityNote` is null for a city with a station. For Guaraci it's "Nenhuma estação de chuva em Guaraci. A mais próxima fica em {cidade}, a {n} km." with the values computed from the stations given, measured from the middle of the city's box.
  - `RainPanel` in scope `campinas`: "Onde mais choveu" lists only that region's stations; the count reads "14 estações com dados e 2 sem dados nesta janela, na região de Campinas."; there is no `FloodList`, and the text "Alagamentos: só há dados da cidade de São Paulo." shows instead.
  - In scope `state` and the default one, `FloodList` shows as today.
  - A region without any station says "Nenhuma estação nesta região.", never that it didn't rain.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Implement. `RegionSelect` is Mantine's `NativeSelect`, labelled "Região", under the search box. Choosing a region patches the URL and moves the map to `scopeBounds`. Picking a city sets its region, moves the map to the city and shows its `cityNote`. The panel's title becomes "Chuva em São Paulo", with the region under it.
- [ ] **Step 4:** Run the tests. Expected: PASS. Commit: `feat(rain): choose a region and search the whole state`.

### Task 7: The map

- [ ] **Step 1:** Write the failing tests in `map-layers.test.ts`:
  - Rain circles have a zoom stop at 5 with radii 1.5 for silent and dry and 3, 3.5, 4.5, 5.5 and 6.5 for bands 1 to 5. The stops at 8 and 13 don't change.
  - `LEVEL_SIZES` starts at `[5, 0.35]`, and `levelShift(5)` is `18 * 0.35`.
  - `toArea(warning, null)` is empty; with shapes, it has one polygon group per city.
- [ ] **Step 2:** Run them. Expected: FAIL.
- [ ] **Step 3:** Implement. The first view is `scopeBounds` of the URL's region. `toArea` gets its shapes from `loadCityShapes()` when a warning is chosen; if that fails, show in the panel "Não foi possível mostrar a área do aviso." with "Tentar de novo". Warning borders are 0.5 px wide at zoom 6 and 1.5 px at zoom 9. Delete `metro.ts`, `metro-cities.json` and `metro-outline.json`.
- [ ] **Step 4:** Run the tests, then `bun run build`. Expected: PASS, with `city-shapes` in its own file that isn't requested when the page opens (check the network list).
- [ ] **Step 5:** Commit: `feat(map): draw the whole state`.

### Task 8: Texts, docs and the final look

- [ ] **Step 1:** Title and description in `__root.tsx`: "ChuvaSP · Chuva no estado de São Paulo agora". In `/about`: the area of each source, that 338 cities had no rain station on 2026-12-24, what the regions are (with IBGE as their source), and that floods cover only the capital.
- [ ] **Step 2:** Update `README.md`, `docs/architecture.md`, `docs/data-sources.md` (units, positions, IBGE) and `docs/operations.md` (`bun scripts/build-cities.ts`). In `AGENTS.md`, add: near me never writes the region to the URL; plain `/api/now` stays limited to the 39 cities until tabs from before this release are gone; new `IN_METRES` ids need evidence.
- [ ] **Step 3:** Search `src`, `docs/*.md` and `README.md` for "Grande São Paulo", "metro" and "39". Every match left must still be true.
- [ ] **Step 4:** Run the format check, lint, type check, tests with `MONGODB_TEST_URI`, and build.
- [ ] **Step 5:** With a local collection, look at 375 px and desktop, light and dark, console open: the default view, `?region=campinas`, `?region=state` with rivers on, a chosen warning, a search for Guaraci, and near me with the location set to Campinas, Bauru and Rio de Janeiro. In the network list, no request holds the position, city or region after near me.
- [ ] **Step 6:** Commit: `docs: describe the whole state`.

## After the release

- Until the first collection, up to 15 minutes, regions other than Greater São Paulo have no stations. Check that they say so.
- Check that a run on Vercel stays well under 60 s, and compare the station counts with the table above.
- **Later:** remove the `"metro"` answer once old tabs are gone; remember the last region; look for flood sources in other cities.
