# Platform check

What really runs on Vercel, tested on 2026-12-22 with `GET /api/health`. Region `gru1` in every successful case.

| Requested                                | Result                                         |
| ---------------------------------------- | ---------------------------------------------- |
| `bunVersion: "1.5.x"` in `vercel.json`   | Deploys, but runs Bun 1.3.14                   |
| `functions.runtime: "bun1.5.x"` in Nitro | Rejected: `NOW_SANDBOX_WORKER_INVALID_RUNTIME` |
| `bunVersion: "1.4.x"` in `vercel.json`   | Runs Bun 1.4.5. **In use**                     |

Nitro knows only `1.4.x` and `1.x`, so it turned `1.5.x` into the generic `bun1.x`.

Bun 1.5 is still used for development, tests and CI. Keep 1.5-only APIs out of deployed code until Vercel offers 1.5.

MongoDB driver 8 connects to Atlas (`sa-east-1`) from Bun 1.4.5.

## Data sources from `gru1`

One request each, from a preview function. All answered 200.

| Source                  | Size   | Time   |
| ----------------------- | ------ | ------ |
| SIBH rain, 1 h          | 474 kB | 202 ms |
| SIBH river levels, 24 h | 360 kB | 596 ms |
| Cemaden alerts          | 4 kB   | 100 ms |
| INMET warnings          | 279 kB | 426 ms |
| CGE floods              | 25 kB  | 42 ms  |
| GeoSampa                | 253 kB | 210 ms |

The route that ran this test was removed afterwards.
