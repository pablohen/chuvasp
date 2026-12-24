import { describe, expect, it } from "bun:test";
import { CITIES, citySlug } from "~/features/area/cities";
import { SITE_URL } from "~/lib/site";
import { Route } from "./routes/sitemap[.]xml";

const get = () =>
  (Route.options.server!.handlers as unknown as { GET: () => Response }).GET();

describe("/sitemap.xml", () => {
  it("lists every page by its full address", async () => {
    const xml = await get().text();
    expect(xml.startsWith('<?xml version="1.0" encoding="UTF-8"?>')).toBe(true);
    expect(xml).toContain(
      '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">',
    );
    const urls = [...xml.matchAll(/<url><loc>([^<]+)<\/loc><\/url>/g)].map(
      (m) => m[1],
    );
    expect(urls).toHaveLength(649);
    expect(new Set(urls)).toEqual(
      new Set(
        [
          "/",
          "/cities",
          "/floods",
          "/about",
          ...[...CITIES.values()].map((c) => `/cities/${citySlug(c.name)}`),
        ].map((path) => SITE_URL + path),
      ),
    );
  });

  it("is XML, cached for a day", () => {
    const { headers } = get();
    expect(headers.get("Content-Type")).toBe("application/xml; charset=utf-8");
    expect(headers.get("Cache-Control")).toBe(
      "public, max-age=86400, s-maxage=86400",
    );
  });

  it("is named by robots.txt, which keeps the API out", async () => {
    const robots = await Bun.file(
      new URL("../public/robots.txt", import.meta.url),
    ).text();
    expect(robots).toContain(`\nSitemap: ${SITE_URL}/sitemap.xml\n`);
    expect(robots).toContain("\nDisallow: /api/\n");
    // City pages ask for it on mount: without it, a crawler sees a failure.
    expect(robots).toContain("\nAllow: /api/cities/\n");
  });
});
