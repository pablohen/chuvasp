import { createIsomorphicFn } from "@tanstack/react-start";
import { cityBySlug } from "~/features/area/cities";
import { type CityResponse, CityResponseSchema } from "./schemas";

export async function fetchCity(
  slug: string,
  signal?: AbortSignal,
): Promise<CityResponse> {
  const res = await fetch(`/api/cities/${slug}`, { signal });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return CityResponseSchema.parse(await res.json());
}

/**
 * What the page starts with; null when it can't be read, which on the server
 * also makes the response a 503.
 */
export const loadCityPage = createIsomorphicFn()
  .server(async (slug: string): Promise<CityResponse | null> => {
    const city = cityBySlug(slug);
    if (!city) return null;
    const { getDb } = await import("~/lib/db.server");
    const { loadCity } = await import("./city.server");
    try {
      return await loadCity(await getDb(), city, new Date());
    } catch (err) {
      console.error("city: database error:", err);
      const { setResponseStatus } =
        await import("@tanstack/react-start/server");
      setResponseStatus(503);
      return null;
    }
  })
  .client((slug: string): Promise<CityResponse | null> =>
    fetchCity(slug).catch(() => null),
  );
