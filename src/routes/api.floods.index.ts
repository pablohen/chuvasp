import { createFileRoute } from "@tanstack/react-router";

const NO_STORE = { "Cache-Control": "no-store" };

/** GET /api/floods: the days with floods and the streets flooded most. */
export const Route = createFileRoute("/api/floods/")({
  server: {
    handlers: {
      GET: async ({ request }) => {
        // Each query would be a new entry in the CDN.
        if (new URL(request.url).search)
          return Response.json(
            { error: "Esta rota não aceita parâmetros" },
            { status: 400, headers: NO_STORE },
          );
        const { getDb } = await import("~/lib/db.server");
        const { loadFloodHistory } =
          await import("~/features/floods/history.server");
        try {
          return Response.json(
            await loadFloodHistory(await getDb(), new Date()),
            {
              // It counts today's floods.
              headers: { "Cache-Control": "public, max-age=60, s-maxage=60" },
            },
          );
        } catch (err) {
          console.error("flood history: database error:", err);
          return Response.json(
            { error: "Dados indisponíveis" },
            { status: 503, headers: NO_STORE },
          );
        }
      },
    },
  },
});
