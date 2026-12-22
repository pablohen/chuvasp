import { createFileRoute } from "@tanstack/react-router";

/** GET /api/health: which runtime and region answer, and whether MongoDB does. */
export const Route = createFileRoute("/api/health")({
  server: {
    handlers: {
      GET: async () => {
        const { getDb } = await import("~/lib/db.server");
        let mongo: "ok" | "error" = "ok";
        try {
          await (await getDb()).command({ ping: 1 });
        } catch (err) {
          console.error("health: MongoDB ping failed:", err);
          mongo = "error";
        }
        return Response.json(
          {
            bun: process.versions.bun ?? null,
            region: process.env.VERCEL_REGION ?? null,
            mongo,
          },
          {
            status: mongo === "ok" ? 200 : 503,
            headers: { "Cache-Control": "no-store" },
          },
        );
      },
    },
  },
});
