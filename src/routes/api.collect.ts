import { createFileRoute } from "@tanstack/react-router";

/** POST /api/collect: one collection run, called by the Vercel Schedule. */
export const Route = createFileRoute("/api/collect")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { isAuthorized } = await import("~/lib/auth.server");
        if (!isAuthorized(request, process.env.CRON_SECRET))
          return Response.json({ error: "Unauthorized" }, { status: 401 });
        const { getDb } = await import("~/lib/db.server");
        const { collectRain } = await import("~/features/rain/collect.server");
        const { collectLevels } =
          await import("~/features/levels/collect.server");
        const { collectWarnings } =
          await import("~/features/warnings/collect.server");
        const { collectFloods } =
          await import("~/features/floods/collect.server");
        const { collectFloodRain } =
          await import("~/features/floods/rain.server");
        const { collectRainDays } =
          await import("~/features/month/collect.server");
        try {
          const db = await getDb();
          const now = new Date();
          const runs = [
            collectRain(db, now),
            collectLevels(db, now),
            collectWarnings(db, now),
            collectFloods(db, now),
            collectRainDays(db, now),
            collectFloodRain(db, now),
          ] as const;
          // Each records its own source's failure and only throws when the
          // database fails; even then, let the others finish.
          await Promise.allSettled(runs);
          const [rain, levels, warnings, floods, rainDays, floodRain] =
            await Promise.all(runs);
          // Past days' rain is tried again later, so it isn't in `ok`.
          const ok =
            rain.ok &&
            levels.ok &&
            warnings.inmet.ok &&
            warnings.cemaden.ok &&
            floods.ok;
          return Response.json(
            { rain, levels, warnings, floods, rainDays, floodRain },
            { status: ok ? 200 : 502 },
          );
        } catch (err) {
          console.error("collect: database error:", err);
          return Response.json(
            { error: "Database unavailable" },
            { status: 503 },
          );
        }
      },
    },
  },
});
