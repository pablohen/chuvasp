# AGENTS.md

Guidance for AI coding agents (and humans) working in this repository.

ChuvaSP is a TanStack Start app on Bun that maps rain in the São Paulo metro area. A Vercel Schedule calls `POST /api/collect` every 15 minutes, which stores one snapshot in MongoDB. The browser polls `GET /api/now` and does all the filtering.

[Design](docs/superpowers/specs/2026-12-22-chuvasp-design.md) · [plans](docs/superpowers/plans)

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
- **A run is all or nothing.** If any of SIBH's three windows fails, the previous snapshot stays. A partial one would show working stations as silent.
- **A strange response is a failure**, never an empty map.
- Stations that report once a day appear only in the 24-hour window.
- Totals above 200, 400 and 700 mm (1, 6 and 24 h) are treated as broken gauges, so as missing. The longer windows stay hidden until the spike has left them.
- Silent stations stay on the map for 7 days after their last reading.
- Never say a place or route is safe. The app shows measurements only.
- The visitor's position is never sent to the server, logged or stored.
- Store UTC, show `America/Sao_Paulo`. GeoJSON order is `[longitude, latitude]`.
- Rain colours in `bands.ts` and `app.css` must match, and pass the dataviz palette validator.
- Data refreshes never move the map.

## Tests

Tests sit next to the code and use real SIBH responses, cut down, in `fixtures/`. Database tests use a throwaway database and are skipped without `MONGODB_TEST_URI`; CI always sets it.
