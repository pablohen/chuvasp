import { createFileRoute, notFound, redirect } from "@tanstack/react-router";
import { type City, cityBySlug, citySlug } from "~/features/area/cities";
import { CityPage } from "~/features/city/components/CityPage";
import { loadCityPage } from "~/features/city/load";
import { useCity } from "~/features/city/use-city";
import { ContentPage } from "~/lib/content-page";
import { pageHead } from "~/lib/page-head";

/** One city's rain, warnings and rivers now. */
export const Route = createFileRoute("/cities/$slug")({
  beforeLoad: ({ params: { slug } }) => {
    if (cityBySlug(slug)) return;
    const right = citySlug(slug);
    if (!cityBySlug(right)) throw notFound();
    throw redirect({
      to: "/cities/$slug",
      params: { slug: right },
      statusCode: 308,
    });
  },
  loader: {
    handler: ({ params: { slug } }) => loadCityPage(slug),
    // Old data would show as just loaded.
    staleReloadMode: "blocking",
  },
  headers: ({ loaderData }) => ({
    "Cache-Control": loaderData
      ? "public, max-age=0, s-maxage=180, stale-while-revalidate=60"
      : "no-store",
  }),
  head: ({ params: { slug } }) => {
    // It also runs for the cities that aren't found.
    const city = cityBySlug(slug);
    if (!city) return {};
    // No values: search results keep old text. And many cities have no station.
    return pageHead(
      `Chuva em ${city.name}`,
      `Chuva nas estações de ${city.name} ou nas mais próximas, avisos oficiais e nível dos rios onde há medição.`,
      `/cities/${slug}`,
    );
  },
  component: CityRoute,
});

function CityRoute() {
  const { slug } = Route.useParams();
  // Keyed, so nothing of the last city carries over.
  return <Loaded key={slug} slug={slug} city={cityBySlug(slug) as City} />;
}

function Loaded({ slug, city }: { slug: string; city: City }) {
  const { data, error, retrying, retry, nowMs } = useCity(
    slug,
    Route.useLoaderData(),
  );
  return (
    <ContentPage maxWidth={1320}>
      <CityPage
        city={city}
        data={data}
        error={error}
        retrying={retrying}
        onRetry={retry}
        nowMs={nowMs}
      />
    </ContentPage>
  );
}
