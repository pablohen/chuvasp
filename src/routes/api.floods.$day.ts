import { createFileRoute } from "@tanstack/react-router";

const NO_STORE = { "Cache-Control": "no-store" };

/** GET /api/floods/:day: one day's floods. */
export const Route = createFileRoute("/api/floods/$day")({
  server: {
    handlers: {
      GET: async ({ params: { day }, request }) => {
        // Each query would be a new entry in the CDN.
        if (new URL(request.url).search)
          return Response.json(
            { error: "Esta rota não aceita parâmetros" },
            { status: 400, headers: NO_STORE },
          );
        const { isHistoryDay, isUnsettled, loadFloodDay } =
          await import("~/features/floods/history.server");
        const now = new Date();
        if (!isHistoryDay(day, now))
          return Response.json(
            { error: "Dia fora do histórico" },
            { status: 404, headers: NO_STORE },
          );
        const { getDb } = await import("~/lib/db.server");
        try {
          const found = await loadFloodDay(await getDb(), day);
          // An unread day would otherwise say so long after it was read. A
          // settled one still changes when `PLACE_VERSION` does.
          const fresh = found.readAt === null || isUnsettled(day, now);
          return Response.json(found, {
            headers: {
              "Cache-Control": `public, max-age=60, s-maxage=${fresh ? 60 : 3600}`,
            },
          });
        } catch (err) {
          console.error("flood day: database error:", err);
          return Response.json(
            { error: "Dados indisponíveis" },
            { status: 503, headers: NO_STORE },
          );
        }
      },
    },
  },
});
