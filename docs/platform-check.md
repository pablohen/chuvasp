# Platform check

What really runs on Vercel, tested on 2026-12-22 with `GET /api/health`. Region `gru1` in every successful case.

| Requested                                | Result                                         |
| ---------------------------------------- | ---------------------------------------------- |
| `bunVersion: "1.5.x"` in `vercel.json`   | Deploys, but runs Bun 1.3.14                   |
| `functions.runtime: "bun1.5.x"` in Nitro | Rejected: `NOW_SANDBOX_WORKER_INVALID_RUNTIME` |
| `bunVersion: "1.4.x"` in `vercel.json`   | Runs Bun 1.4.5. **In use**                     |

Nitro knows only `1.4.x` and `1.x`, so it turned `1.5.x` into the generic `bun1.x`.

Bun 1.5 is still used for development, tests and CI. Keep 1.5-only APIs out of deployed code until Vercel offers 1.5.

Still to check: MongoDB and the data sources from `gru1`, which need the project's environment variables.
