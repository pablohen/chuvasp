# ChuvaSP Levels, Warnings and Search Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Add river levels, official warnings, 24-hour station history and a search box to the live rain map.

**Architecture:** `/api/collect` gains two independent sources, levels (SIBH) and warnings (INMET and CEMADEN). `/api/now` returns them in new optional fields. Station history is read from SIBH on demand through `/api/stations/:id`. Search runs entirely in the browser.

**Tech Stack:** Unchanged from the live rain plan. No new dependencies.

**Spec:** `docs/superpowers/specs/2026-12-22-chuvasp-design.md`, step 3 of its build order. Search is not in the spec; the user asked for it on 2026-12-23.

## Global Constraints

Everything in `AGENTS.md` applies. In particular:

- Missing is `null`, never `0`, and never looks like a real value.
- A strange response is a failure, never an empty list. A failed source keeps its last good data.
- Never say a place is safe. Level stations show a trend only, with no "flood level" claim.
- Store UTC, show `America/Sao_Paulo`. GeoJSON order is `[longitude, latitude]`.
- Interface in Brazilian Portuguese; code and URLs in English.
- Search text and the visitor's position never leave the browser.
- Data refreshes never move the map.
- No Bun 1.5-only APIs in deployed code.
- Tests never call the real sources.

**Backward compatibility:** open tabs run the old code, whose schema accepts only `"rain"` in `sources[].id`. **Never add an entry to `sources`.** New fields are optional, because the CDN can also serve an old response to new code.

## What the sources returned on 2026-12-23

| Finding                                                                                                                                                      | Consequence                                                       |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------ | ----------------------------------------------------------------- |
| 240 level stations in the metro area over 24 h; 221 over 1 h                                                                                                 | The 24-hour list decides which exist, as for rain                 |
| 192 values lie between 50,000 and 100,000, consistent with centimetres above sea level (76,565 = 765.65 m). The other 48 use local references, some negative | Show centimetres only for the 192; the others show the trend word |
| `value` is the window's average and `qtd` its number of readings                                                                                             | The 1 and 3-hour windows give the average of the two hours before |
| With a 10 cm threshold: 41 rising, 7 falling, 173 steady                                                                                                     | A usable threshold                                                |
| Some sensors are listed twice under two owners, with the same average, minimum and maximum                                                                   | Merge them                                                        |
| No level id is also a rain id                                                                                                                                | `?station=` can serve both                                        |
| Hourly history is newest first, `date` is UTC (`"2026/12/23 20"`), and hourly rain adds up to the 24-hour total for the 3 stations checked                   | Chart hourly `value` directly                                     |
| An unknown station returns `{"measurements":[]}`                                                                                                             | Check the id against our database first                           |
| INMET lists one warning in both `hoje` and `futuro`, and drops `curl` connections but answers Bun                                                            | Merge by `id_aviso`; read it with Bun                             |
| CEMADEN had no alerts: `{"alertas":[],"atualizado":"23-12-2026 20:48:02 UTC"}`                                                                               | Zero is valid only with a recent `atualizado`                     |

## Decisions to check **(call)**

1. **Weather unrelated to rain is hidden.** Today's INMET list has a "Grande Perigo" heat wave. The app hides a short list of events (heat, cold, frost, low humidity) and shows everything else, so an unfamiliar event is never dropped silently.
2. **River levels are off by default**, behind a switch.
3. **A warning's area is drawn only when you choose it.** Most cover all 39 municipalities and would tint the whole map.
4. **CEMADEN alert times are read as Brasília time.** The feed doesn't label them, but in 337 archived copies no alert is ever less than 3 hours old when read as UTC, and one was fetched 37 seconds after its creation when read as UTC-3.
5. **Search covers stations and municipalities**, not streets or addresses.

## Review Focus

1. **INMET or CEMADEN fails while rain works.** Rain still updates, the last warnings stay with their age, and the panel never says "no warnings". (Tasks 3 and 6)
2. **A warning is cancelled or replaced by a newer version.** It disappears at the next successful read, and never shows twice. (Task 3)
3. **An old tab reads the new response, or the new code reads an old one.** Both work. (Task 1)
4. **A level sensor jumps by metres because it broke.** No trend is shown. (Task 2)
5. **A history hour has no reading.** The chart shows a gap, not zero. (Task 4)

## Files and parallel work

Task 1 goes first. **Tasks 2 to 5 touch separate files and run at the same time.** Task 6 joins them. While 2 to 5 share the checkout, their agents run only their own tests, edit only their own files and do not commit; the coordinator commits each one.

| Task | Files                                                                                                                                        |
| ---- | -------------------------------------------------------------------------------------------------------------------------------------------- |
| 1    | `src/features/rain/schemas.ts`, `src/lib/fetch-json.server.ts`, `src/features/rain/collect.server.ts`                                        |
| 2    | `src/features/levels/` (`parse.ts`, `collect.server.ts`, `trend.ts`, `fixtures/`)                                                            |
| 3    | `src/features/warnings/` (`inmet.ts`, `cemaden.ts`, `collect.server.ts`, `active.ts`, `fixtures/`, `components/WarningList.tsx`)             |
| 4    | `src/features/history/` (`parse.ts`, `history.server.ts`, `use-history.ts`, `components/HistoryChart.tsx`), `src/routes/api.stations.$id.ts` |
| 5    | `src/features/search/` (`match.ts`, `components/SearchBox.tsx`), `src/features/rain/metro-cities.json`                                       |
| 6    | `now.server.ts`, `api.collect.ts`, `api.test.ts`, `RainView.tsx`, `RainMap.tsx`, `RainPanel.tsx`, `app.css`, `README.md`, `AGENTS.md`        |

---

### Task 1: Shared contract

**Interfaces, produced for every other task:**

```ts
// schemas.ts
export type Trend = "rising" | "steady" | "falling";
LevelStationSchema: { id, name, owner, city: string; lat, lon, gap: number;
  lastAt: iso; trend: Trend | null; changeCm: number | null }
WarningSchema: { id: string; source: "inmet" | "cemaden"; event: string;
  severity: 1 | 2 | 3; severityLabel: string; cities: string[] /* IBGE codes */;
  startsAt: iso | null; endsAt: iso | null; firstSeenAt: iso; risks: string[] }
SourceStatusSchema: { lastSuccessAt: iso | null; failing: boolean }
HistoryResponseSchema: { id: string; kind: "rain" | "level";
  points: { at: iso; value: number | null }[] }

// NowResponseSchema gains, all optional:
levels?: { status: SourceStatus; stations: LevelStation[] }
warnings?: { inmet: SourceStatus; cemaden: SourceStatus; items: Warning[] }

// RainSearchSchema gains, invalid values falling back to undefined:
levels?: true
warning?: string

// fetch-json.server.ts
fetchJson(url: string, label: string, fetcher?: typeof fetch): Promise<unknown>

// collect.server.ts
SourceDoc["_id"]: "rain" | "levels" | "inmet" | "cemaden"
recordSource(db: Db, id: SourceDoc["_id"], now: Date, error: unknown | null): Promise<void>
```

`fetchJson` keeps today's behaviour: 20-second timeout, one retry, and an error naming `label` when the status is not 2xx. `recordSource` replaces the two `sources.updateOne` calls in `collectRain`.

- [ ] **Step 1: Write failing tests** in `schemas.test.ts` and `fetch-json.server.test.ts`:
  - a response without `levels` and `warnings` parses;
  - a full new response parses with a copy of the **old** schema pasted into the test (`sources[].id` as `z.literal("rain")`);
  - `?levels=true&warning=inmet:1` parses, and `?levels=banana` gives `levels: undefined`;
  - `fetchJson` retries once after a 500, and throws `"X: HTTP 500"` after two.
- [ ] **Step 2: Run** `bun test src/features/rain/schemas.test.ts src/lib`. Expected: the new tests fail.
- [ ] **Step 3: Implement.** The existing rain tests must pass unchanged.
- [ ] **Step 4: Run** the full suite and `bun check`. Expected: all pass.
- [ ] **Step 5: Commit** `refactor: share source fetching and status`, then `feat: add levels and warnings to the API types`.

---

### Task 2: River levels

**Interfaces:**

```ts
// parse.ts
levelUrl(hours: 1 | 3 | 24): string   // station_type_id=1
type LevelReading = Omit<LevelStation, "lastAt"> & { lastAt: Date }
parseLevels(raw: Record<1 | 3 | 24, unknown>): LevelReading[]
// trend.ts
levelTrend(h1: Window | undefined, h3: Window | undefined): { trend: Trend | null; deltaCm: number | null }
type Window = { value: number; qtd: number }
// collect.server.ts
type LevelDoc = Omit<LevelReading, "id"> & { _id: string }      // collection "levels"
collectLevels(db: Db, now: Date, fetcher?: typeof fetch): Promise<{ ok: boolean; stations: number }>
```

**Rules:**

- `previous = (h3.value * h3.qtd - h1.value * h1.qtd) / (h3.qtd - h1.qtd)`; `delta = h1.value - previous`.
- `delta >= 10` is rising, `<= -10` falling, otherwise steady.
- Null trend when either window is missing, when `h3.qtd <= h1.qtd`, or when `|delta| > 1000` (a broken sensor).
- `changeCm` is the rounded delta only when the 24-hour `value` is between 50,000 and 100,000; otherwise null.
- `qtd` arrives as a string.
- Two stations within 1 km with the same 24-hour `value`, `min_value` and `max_value` are one sensor: keep the lower numeric id.
- City filter, position box and "over half malformed" follow `sibh.ts`; export its helpers rather than copying them.
- All or nothing, like rain. Upsert `levels` by id. A station absent from the 24-hour list keeps its document but its trend becomes null.

- [ ] **Step 1: Cut fixtures** from the real responses `lv1.json`, `lv3.json` and `lv24.json` in `/private/tmp/claude-501/s/736727763665/scratchpad/src/`: about 12 stations, including Mercado Municipal, one duplicated pair, one local-reference station, one silent in the last hour, and one outside the metro area.
- [ ] **Step 2: Write failing tests:** each rule above; a changed response shape throws; no metro stations throws; one failing window leaves the stored levels untouched and marks the source as failing; running twice changes nothing.
- [ ] **Step 3: Run** `MONGODB_TEST_URI=mongodb://localhost:27019 bun test src/features/levels`. Expected: FAIL.
- [ ] **Step 4: Implement, then run again.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(levels): collect river levels`.

---

### Task 3: Official warnings

**Interfaces:**

```ts
// inmet.ts, cemaden.ts
type ParsedWarning = Omit<Warning, "startsAt" | "endsAt" | "firstSeenAt"> & { startsAt: Date | null; endsAt: Date | null }
INMET_URL, CEMADEN_URL: string
parseInmet(raw: unknown): ParsedWarning[]
parseCemaden(raw: unknown, now: Date): ParsedWarning[]
// collect.server.ts
type WarningDoc = Omit<ParsedWarning, "id"> & { _id: string; firstSeenAt: Date; lastSeenAt: Date }  // collection "warnings"
collectWarnings(db: Db, now: Date, fetcher?: typeof fetch): Promise<{ inmet: { ok: boolean }; cemaden: { ok: boolean } }>
// active.ts
warningPhase(w: Warning, nowMs: number): "active" | "upcoming" | "ended"
sortWarnings(items: Warning[], nowMs: number): Warning[]   // active first, then severity, then start; ended removed
// components/WarningList.tsx
WarningList(props: { warnings: NonNullable<NowResponse["warnings"]>; nowMs: number;
  selected: string | undefined; onSelect: (id: string | undefined) => void })
```

**INMET rules:**

- Merge `hoje` and `futuro` by `id_aviso`, keeping the highest `id_sequencia`. Id is `inmet:<id_aviso>`.
- Keep warnings whose `geocodes` include a metro municipality, and store only those codes.
- Drop `encerrado: true`, and these events, compared without accents or case: `Onda de Calor`, `Onda de Frio`, `Baixa Umidade`, `Declínio de Temperatura`, `Geada`.
- `inicio` and `fim` are `YYYY-MM-DD HH:mm` in Brasília, UTC-3.
- Severity: `Perigo Potencial` 1, `Perigo` 2, `Grande Perigo` 3. An unknown one is kept with its own label as 2.
- Both arrays empty is valid; a missing array throws.

**CEMADEN rules:**

- Keep `status === 1` in metro municipalities. Id is `cemaden:<cod_alerta>`. `startsAt` is `datahoracriacao`, `YYYY-MM-DD HH:mm:ss.SSS` in UTC-3. The feed gives no end, so `endsAt` is null.
- `evento` arrives as "Movimentos de Massa - Moderado": the event is the part before " - ". The other type seen is "Risco Hidrológico".
- Severity: `Moderado` 1, `Alto` 2, `Muito Alto` 3; unknown as above.
- Throw when `atualizado` is missing, unreadable, or more than 3 hours from `now`.

**Collection rules:** the two sources never affect each other. Each success upserts what it saw with `lastSeenAt = now`, setting `firstSeenAt` only on insert. Documents are kept forever. A warning is current when its `lastSeenAt` equals its source's `lastSuccessAt`, so a cancelled one leaves at the next successful read, while a failed read keeps the last known list.

**List copy:** title "Avisos oficiais". Each row is a button with an icon, the severity in words, the event, the area ("Toda a Grande São Paulo" for 39, up to 3 names, otherwise "N municípios"), the times, and the source. Empty with both sources working: "Nenhum aviso de chuva ou deslizamento do INMET ou do Cemaden para a região." If a source is failing or was never read: "Não foi possível consultar o INMET agora." (or Cemaden), with the age of the last read, and the empty message is not shown. Severity colours come with the word and icon, never alone.

- [ ] **Step 1: Cut fixtures.** INMET from `inmet.json` in the scratchpad: three warnings covering the metro area (including the heat wave), one outside it, without `icone`, with short polygons. CEMADEN from the real empty response, plus the recorded alert 3890 (Franco da Rocha, 3516408, "Movimentos de Massa - Moderado", status 1).
- [ ] **Step 2: Write failing tests** for every rule above, plus: INMET failing while CEMADEN works; a warning gone from the next read is not current; a failed read keeps it current; the empty message is absent when a source fails.
- [ ] **Step 3: Run** `MONGODB_TEST_URI=mongodb://localhost:27019 bun test src/features/warnings`. Expected: FAIL.
- [ ] **Step 4: Implement, then run again.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(warnings): collect INMET and CEMADEN warnings`.

---

### Task 4: Station history

**Interfaces:**

```ts
// parse.ts
historyUrl(id: string, now: Date): string
parseHistory(raw: unknown, kind: "rain" | "level", now: Date): HistoryResponse["points"]
// history.server.ts
loadHistory(db: Db, id: string, now: Date, fetcher?: typeof fetch): Promise<HistoryResponse | null>
// use-history.ts
useHistory(id: string | undefined): { data?: HistoryResponse; error: Error | null; loading: boolean }
// components/HistoryChart.tsx
HistoryChart(props: { history: HistoryResponse; daily: boolean })
```

**Rules:**

- `parseHistory` returns exactly 24 points, oldest first, one per UTC hour ending with the current one. An hour without a row is null.
- Rain is in mm, rounded to 0.1; negative or above 200 becomes null. Level points are the change in cm from the first known point, so no reference height is implied.
- `loadHistory` returns null when the id is in neither `stations` nor `levels`, without calling SIBH.
- `GET /api/stations/:id`: 200 with `s-maxage=600`; 404 and 502 with `no-store`. The id must match `/^\d{1,10}$/`, otherwise 404.
- **Chart:** follow the `dataviz` skill. Inline SVG, bars for rain and a line for level, one axis, gaps for null, hover and keyboard tooltip, and a visually hidden table. A level chart is titled "Variação do nível em 24 h". Local-reference stations have no confirmed unit, so level axes and tooltips show no number, only the shape and the hour.
- Rain stations that report once a day show "Esta estação envia uma leitura por dia." instead of a chart.

- [ ] **Step 1: Cut fixtures** from `h_hour.json` (level) and `rh0.json` (rain) in the scratchpad.
- [ ] **Step 2: Write failing tests:** 24 points in order; a removed hour is null, not 0; an impossible total is null; unknown id returns null and the fetcher is never called; a changed shape throws; the route's 200, 404 and 502 with their cache headers, in `src/features/history/route.test.ts`.
- [ ] **Step 3: Run** `MONGODB_TEST_URI=mongodb://localhost:27019 bun test src/features/history`. Expected: FAIL.
- [ ] **Step 4: Implement, then run again.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(history): show a station's last 24 hours`.

---

### Task 5: Search

**Interfaces:**

```ts
// metro-cities.json: Record<IBGE code, [lon, lat][][]>, 39 entries, 3 decimals
// match.ts
type SearchItem =
  | { kind: "city"; code: string; name: string }
  | { kind: "rain" | "level"; id: string; name: string; city: string };
searchItems(stations: Station[], levels: LevelStation[]): SearchItem[]
matchItems(items: SearchItem[], query: string, limit?: number): SearchItem[]   // limit 8
cityBounds(code: string): [west: number, south: number, east: number, north: number] | null
// components/SearchBox.tsx
SearchBox(props: { items: SearchItem[]; onPick: (item: SearchItem) => void })
```

**Rules:**

- Ignore accents, case and punctuation. Every word typed must appear in the name or the city: "tamanduatei mercado" finds "Rio Tamanduateí - Mercado Municipal".
- Fewer than 2 letters returns nothing.
- Order: name starts with the query, then a word starts with it, then the rest. Cities come before stations within a tie, then alphabetical in `pt-BR`.
- Names pass through `shortName`.
- Use Mantine's Combobox. Placeholder "Buscar estação, rio ou cidade". Each option shows its type in words ("Cidade", "Chuva", "Nível de rio") and the city. No match: "Nada encontrado para "…"". The field clears after a choice. Arrow keys, Enter and Escape work.

- [ ] **Step 1: Generate `metro-cities.json`** from `/private/tmp/claude-501/s/736727763665/scratchpad/ibge/sp.json`, filtered by `METRO_CITIES`.
- [ ] **Step 2: Write failing tests** for each rule, plus: 39 cities, all with bounds inside the metro box; "sao paulo" finds the city first; an unknown code gives null.
- [ ] **Step 3: Run** `bun test src/features/search`. Expected: FAIL.
- [ ] **Step 4: Implement, then run again.** Expected: PASS.
- [ ] **Step 5: Commit** `feat(search): find stations and cities`.

---

### Task 6: Put it together

**Consumes:** everything above.

- [ ] **Step 1: Write failing tests** in `now.server.test.ts` and `api.test.ts`:
  - `/api/now` includes levels read in the last 7 days, current warnings only, and each source's status; `sources` still holds only `"rain"`;
  - a database without the new collections returns empty lists with `lastSuccessAt: null`;
  - `/api/collect` runs the three collectors with `Promise.allSettled` and returns `{ rain, levels, warnings }`; one throwing does not stop the others; it answers 502 if any source failed.
- [ ] **Step 2: Run them.** Expected: FAIL.
- [ ] **Step 3: Implement the server side, then run them.** Expected: PASS.
- [ ] **Step 4: Map.** Level stations as an extra layer above rain, visible when `?levels=true` or when one is selected. Shapes differ from rain dots: triangle up, triangle down, horizontal bar, and a hollow diamond for no trend. Draw the icons on a canvas and add them with `map.addImage`; `setStyle` discards images, so add them again on every `style.load`. The tap rule covers both layers. A selected warning fills and outlines its municipalities below the stations.
- [ ] **Step 5: Panel.** Order: title, search, warnings, age, station details when one is selected, the 1/6/24 switch, legend, "Nível dos rios" switch with its own legend, "Perto de mim", lists, notes. Choosing a city fits its bounds once; choosing a level station also sets `levels`. Station details hold the chart. Level popups say "Subindo", "Estável", "Baixando" or "Sem tendência", with "+68 cm em relação às 2 horas anteriores" only when `changeCm` is known, plus "O ChuvaSP não avalia o risco de transbordamento." (the first wording, "Não indica risco", could be read as an all-clear)
- [ ] **Step 6: Colours.** Add level and warning colours to `bands.ts` and `app.css`, and run the dataviz validator for light and dark.
- [ ] **Step 7: Full checks:** `bun fmt --check`, `bun lint`, `bun check`, all tests, build.
- [ ] **Step 8: Browser**, at 375 px and desktop, light and dark, console open: search by keyboard and touch; turn levels on and swap the theme; open a rain and a level history; select a warning; open an old link; confirm a refresh does not move the map.
- [ ] **Step 9: Documentation.** Update the `README.md` sources and the `AGENTS.md` data rules.
- [ ] **Step 10: Commit** in separate pieces: API, map, panel, docs.

Then one fresh reviewer checks the whole branch. **Releasing needs the user's approval.**
