import { createFileRoute } from "@tanstack/react-router";
import { CITIES, citySlug } from "~/features/area/cities";
import { SITE_URL } from "~/lib/site";

/** GET /sitemap.xml: every page, for search engines. */
export const Route = createFileRoute("/sitemap.xml")({
  server: {
    handlers: {
      GET: () => {
        const paths = [
          "/",
          "/cities",
          "/floods",
          "/about",
          ...[...CITIES.values()].map((c) => `/cities/${citySlug(c.name)}`),
        ];
        // Slugs have no character that XML would need escaped.
        const urls = paths
          .map((path) => `<url><loc>${SITE_URL}${path}</loc></url>`)
          .join("\n");
        return new Response(
          `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls}
</urlset>
`,
          {
            headers: {
              "Content-Type": "application/xml; charset=utf-8",
              "Cache-Control": "public, max-age=86400, s-maxage=86400",
            },
          },
        );
      },
    },
  },
});
