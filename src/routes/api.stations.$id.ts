import { createFileRoute } from "@tanstack/react-router";

const NO_STORE = { "Cache-Control": "no-store" };

/** GET /api/stations/:id: one station's last 24 hours, read from SIBH. */
export const Route = createFileRoute("/api/stations/$id")({
  server: {
    handlers: {
      GET: async ({ params: { id }, request }) => {
        // Each query would be a new entry in the CDN, and a new call to SIBH.
        if (new URL(request.url).search)
          return Response.json(
            { error: "Esta rota não aceita parâmetros" },
            { status: 400, headers: NO_STORE },
          );
        const notFound = () =>
          Response.json(
            { error: "Estação não encontrada" },
            { status: 404, headers: NO_STORE },
          );
        if (!/^\d{1,10}$/.test(id)) return notFound();
        const { getDb } = await import("~/lib/db.server");
        const { loadHistory } =
          await import("~/features/history/history.server");
        try {
          const history = await loadHistory(await getDb(), id, new Date());
          if (!history) return notFound();
          return Response.json(history, {
            headers: { "Cache-Control": "public, max-age=60, s-maxage=600" },
          });
        } catch (err) {
          console.error("station history failed:", err);
          return Response.json(
            { error: "Histórico indisponível" },
            { status: 502, headers: NO_STORE },
          );
        }
      },
    },
  },
});
