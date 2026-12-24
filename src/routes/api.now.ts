import { createFileRoute } from "@tanstack/react-router";

/**
 * GET /api/now?area=state: the latest readings. A plain route, so the CDN
 * caches one response for every visitor. Without the query, only the metro
 * area's: see `NowArea`.
 */
export const Route = createFileRoute("/api/now")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        const { getDb } = await import("~/lib/db.server");
        const { buildNow } = await import("~/features/rain/now.server");
        const query = new URL(request.url).searchParams;
        const area = query.get("area") === "state" ? "state" : "metro";
        try {
          return Response.json(
            await buildNow(await getDb(), new Date(), area),
            {
              headers: {
                "Cache-Control":
                  "public, max-age=30, s-maxage=60, stale-while-revalidate=60",
              },
            },
          );
        } catch (err) {
          console.error("now: database error:", err);
          return Response.json(
            { error: "Dados indisponíveis" },
            { status: 503, headers: { "Cache-Control": "no-store" } },
          );
        }
      },
    },
  },
});
