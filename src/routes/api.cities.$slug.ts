import { createFileRoute } from "@tanstack/react-router";
import { cityBySlug } from "~/features/area/cities";

const NO_STORE = { "Cache-Control": "no-store" };

/** GET /api/cities/:slug: one city's rain, rivers and warnings. */
export const Route = createFileRoute("/api/cities/$slug")({
  server: {
    handlers: {
      GET: async ({ params: { slug }, request }) => {
        // Each query would be a new entry in the CDN.
        if (new URL(request.url).search)
          return Response.json(
            { error: "Esta rota não aceita parâmetros" },
            { status: 400, headers: NO_STORE },
          );
        const city = cityBySlug(slug);
        if (!city)
          return Response.json(
            { error: "Cidade não encontrada" },
            { status: 404, headers: NO_STORE },
          );
        const { getDb } = await import("~/lib/db.server");
        const { loadCity } = await import("~/features/city/city.server");
        try {
          return Response.json(
            await loadCity(await getDb(), city, new Date()),
            {
              headers: { "Cache-Control": "public, max-age=60, s-maxage=180" },
            },
          );
        } catch (err) {
          console.error("city: database error:", err);
          return Response.json(
            { error: "Dados indisponíveis" },
            { status: 503, headers: NO_STORE },
          );
        }
      },
    },
  },
});
