import { createFileRoute } from "@tanstack/react-router";

/**
 * GET /api/now: the latest readings. A plain route, so the CDN caches one
 * response for every visitor.
 */
export const Route = createFileRoute("/api/now")({
  server: {
    handlers: {
      GET: async () => {
        const { getDb } = await import("~/lib/db.server");
        const { buildNow } = await import("~/features/rain/now.server");
        try {
          return Response.json(await buildNow(await getDb(), new Date()), {
            headers: {
              "Cache-Control":
                "public, max-age=30, s-maxage=60, stale-while-revalidate=60",
            },
          });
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
