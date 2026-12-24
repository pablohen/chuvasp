# Operations

ChuvaSP runs on Vercel, in São Paulo (`gru1`), with MongoDB Atlas. A push to `main` deploys to production.

## Settings

Set these in Vercel, for Production and for Preview if you use previews:

| Variable      | Meaning                                                                                         |
| ------------- | ----------------------------------------------------------------------------------------------- |
| `MONGODB_URI` | The Atlas connection string                                                                     |
| `MONGODB_DB`  | The database, `chuvasp` if not set. Give previews another one                                   |
| `CRON_SECRET` | 16 or more random characters. Vercel sends it to `/api/collect`; without it, nobody can collect |

`vercel.json` sets Bun 1.4 ([why not 1.5](platform-check.md)) and the 15-minute schedule. `vite.config.ts` sets the region and the 60-second limit.

## After a release

1. `GET /api/health` answers `"mongo": "ok"`, the expected Bun version and `gru1`.
2. After the next quarter hour, every source in `GET /api/now` has a recent `lastSuccessAt` and `failing: false`. They are in `sources`, `levels.status`, `warnings.inmet`, `warnings.cemaden` and `floods.status`.
3. The run finished well under 60 seconds in Vercel's logs.
4. `coverage.read` in `GET /api/floods` grows with each run while the history fills. The first time takes about 30 hours.
5. A second request for `/cities/campinas` is answered by the CDN.

To undo a release, use Vercel's instant rollback to the previous deployment. Older versions ignore collections they don't know, so the database needs no change. Versions from before the whole state would show the other cities' stations for up to 7 days, under "Grande São Paulo": delete them from `stations` and `levels`, by `city`, after such a rollback. They may also show a city's code instead of its name in a warning, until their next collection. Tabs opened before the rollback get only Greater São Paulo, and say that the other warnings weren't read.

## When something fails

| You see                                      | It means                                                                                                     | Do                                                                                             |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------ | ---------------------------------------------------------------------------------------------- |
| `/api/collect` answers 502                   | At least one source failed. The others were stored                                                           | Look for "collection failed" in the logs. A single failure usually clears by itself            |
| `/api/collect` answers 401                   | `CRON_SECRET` is missing or differs                                                                          | Set it in Vercel and deploy again                                                              |
| 503, or `"mongo": "error"`                   | MongoDB can't be reached                                                                                     | Check Atlas, its network access list and `MONGODB_URI`                                         |
| One source keeps failing                     | It is down, or its format changed. The app shows its last data, and says that it is old or may be incomplete | Compare a real response with the feature's `fixtures/`                                         |
| "malformed", "CGE: …" or a Zod error in logs | The source's format changed                                                                                  | Add the new response as a fixture, then change the parser                                      |
| `CGE: unknown district` in logs              | The read worked, but floods in that district have no place on the map                                        | Add the name to `DISTRICT_ALIASES` in `src/features/floods/place.ts` and raise `PLACE_VERSION` |
| `rain of … failed` in logs                   | A past day's totals weren't stored. It doesn't make a 502                                                    | Nothing, if a later run succeeds. See below                                                    |
| `rain near the floods of … failed` in logs   | SIBH failed for that day's floods. It is tried again after 24 hours                                          | Nothing, unless it repeats                                                                     |
| A day of the flood history stays unread      | CGE failed for that day. It is tried again after 24 hours                                                    | Read `failedAt` in `floodDays`, and the logs                                                   |

**A missing day of totals can only be read within about two days**: until about 21:00 in Brasília two days after it, when SIBH's 72-hour window no longer reaches it. After that it stays missing, so fix a failing daily read, or end a rollback, before then.

The two collectors for past days don't write to `sources`: their errors are only in the logs. The last error of each source is also in the `sources` collection, in `lastError`. Some, such as "not read, out of time", are only there.

## Rebuilding generated files

```sh
bun scripts/build-cities.ts        # cities, regions and borders
bun scripts/build-streets.ts       # street names and district borders
bun scripts/build-flood-areas.ts   # estimated flood areas
bun scripts/build-normals.ts       # usual rain per month, from CHIRPS
```

They keep their downloads in `.cache/`. Delete the file or folder there to get newer data. The flood areas take 22 requests of about 35 seconds each. The usual rain takes about 1,100 small requests, 15 to 25 minutes; if it fails, run it again and it goes on. `bun scripts/build-normals.ts 1` tries one month and writes nothing.

After changing the streets or the matching rules, raise `PLACE_VERSION` in `src/features/floods/place.ts`. Every past day is then read from CGE again, 6 per run, over about 30 hours.

After changing the rules in `src/features/floods/rain.ts`, raise `RAIN_VERSION` in `rain.server.ts`. Past days then show no rain until redone, one day per run, newest first.

## Changing the site's address

Change `SITE_URL` in `src/lib/site.ts` and the `Sitemap:` line in `public/robots.txt`, and the addresses expected in `src/pages.test.tsx`.
