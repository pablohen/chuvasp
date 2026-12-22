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
        try {
          const rain = await collectRain(await getDb(), new Date());
          return Response.json({ rain }, { status: rain.ok ? 200 : 502 });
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
