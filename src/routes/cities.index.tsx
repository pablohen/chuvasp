import { Anchor, Box, Stack, Text, Title } from "@mantine/core";
import { createFileRoute, Link } from "@tanstack/react-router";
import { CITIES, citySlug } from "~/features/area/cities";
import { REGIONS } from "~/features/area/regions";
import { ContentPage } from "~/lib/content-page";
import { pageHead } from "~/lib/page-head";

const DESCRIPTION =
  "A página de cada um dos 645 municípios do estado de São Paulo, com as medições de chuva e de nível dos rios e os avisos oficiais.";

const GROUPS = REGIONS.map((region) => ({
  ...region,
  cities: [...CITIES.values()]
    .filter((c) => c.region === region.slug)
    .toSorted((a, b) => a.name.localeCompare(b.name, "pt-BR")),
}));

/** Every city's page, by region. */
export const Route = createFileRoute("/cities/")({
  head: () => pageHead("Chuva por município", DESCRIPTION, "/cities"),
  component: CitiesPage,
});

function CitiesPage() {
  return (
    <ContentPage maxWidth={1320}>
      <Stack gap="lg">
        <Title order={1} size="h2">
          Chuva por município
        </Title>
        <Text>
          Os 645 municípios do estado de São Paulo, por região. Nem todos têm
          estação de chuva.
        </Text>
        {GROUPS.map(({ slug, name, cities }) => (
          <section key={slug} aria-labelledby={slug}>
            <Title order={2} size="h4" id={slug} mb="xs">
              {name}
            </Title>
            {/* Columns, so the alphabet reads down. */}
            <Box component="ul" m={0} p={0} style={{ columns: "10rem" }}>
              {cities.map((city) => (
                <Box
                  component="li"
                  key={city.code}
                  py={4}
                  style={{ listStyle: "none", breakInside: "avoid" }}
                >
                  <Anchor
                    size="sm"
                    // A preload on hover would read the database, 645 times over.
                    renderRoot={(p) => (
                      <Link
                        {...p}
                        to="/cities/$slug"
                        params={{ slug: citySlug(city.name) }}
                        preload={false}
                      />
                    )}
                  >
                    {city.name}
                  </Anchor>
                </Box>
              ))}
            </Box>
          </section>
        ))}
      </Stack>
    </ContentPage>
  );
}
