import { createFileRoute } from "@tanstack/react-router";

const SIBH = "https://cth.daee.sp.gov.br/sibh/api/v2/measurements/now";

/** Temporary: checks that every data source answers from the deployment. */
export const Route = createFileRoute("/api/probe")({
  server: {
    handlers: {
      POST: async ({ request }) => {
        const { isAuthorized } = await import("~/lib/auth.server");
        if (!isAuthorized(request, process.env.CRON_SECRET))
          return new Response("Unauthorized", { status: 401 });
        const today = new Date().toLocaleDateString("pt-BR", {
          timeZone: "America/Sao_Paulo",
        });
        const sources = {
          rain: `${SIBH}?station_type_id=2&hours=1`,
          levels: `${SIBH}?station_type_id=1&hours=24`,
          cemaden: "https://painelalertas.cemaden.gov.br/wsAlertas2",
          inmet: "https://apiprevmet3.inmet.gov.br/avisos/ativos",
          cge: `https://www.cgesp.org/v3/alagamentos.jsp?dataBusca=${encodeURIComponent(today)}`,
          geosampa:
            "http://wfs.geosampa.prefeitura.sp.gov.br/geoserver/geoportal/wfs?service=WFS&version=1.0.0&request=GetCapabilities",
        };
        const results = await Promise.all(
          Object.entries(sources).map(async ([name, url]) => {
            const started = performance.now();
            const ms = () => Math.round(performance.now() - started);
            try {
              const res = await fetch(url, {
                signal: AbortSignal.timeout(20_000),
              });
              const bytes = (await res.arrayBuffer()).byteLength;
              return { name, status: res.status, bytes, ms: ms(), error: null };
            } catch (err) {
              return {
                name,
                status: null,
                bytes: 0,
                ms: ms(),
                error: err instanceof Error ? err.name : "Error",
              };
            }
          }),
        );
        return Response.json(results, {
          headers: { "Cache-Control": "no-store" },
        });
      },
    },
  },
});
