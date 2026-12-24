import { createFileRoute } from "@tanstack/react-router";
import { isHistoryDay, isUnsettled, readEarly } from "~/features/floods/days";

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
        const { loadFloodDay } =
          await import("~/features/floods/history.server");
        const now = new Date();
        if (!isHistoryDay(day, now))
          return Response.json(
            { error: "Dia fora do histórico" },
            { status: 404, headers: NO_STORE },
          );
        const { getDb } = await import("~/lib/db.server");
        try {
          const found = await loadFloodDay(await getDb(), day, now);
          // A day still to be read, or read again, would otherwise say so long
          // after that. A settled one changes only when its rain is worked out,
          // or with `PLACE_VERSION`: an hour late will do.
          const fresh =
            found.readAt === null ||
            readEarly(day, found.readAt) ||
            isUnsettled(day, now);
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
