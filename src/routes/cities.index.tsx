import { Stack, Text, Title } from "@mantine/core";
import { createFileRoute } from "@tanstack/react-router";
import { CityIndex } from "~/features/city/components/CityIndex";
import { ContentPage } from "~/lib/content-page";
import { pageHead } from "~/lib/page-head";

const DESCRIPTION =
  "Os 645 municípios do estado de São Paulo: chuva nas estações de cada um ou nas mais próximas, avisos oficiais e nível dos rios onde há medição.";

/** Every city's page, by region. */
export const Route = createFileRoute("/cities/")({
  // The list changes only with a release, which empties the CDN.
  headers: () => ({ "Cache-Control": "public, max-age=0, s-maxage=86400" }),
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
        <CityIndex />
      </Stack>
    </ContentPage>
  );
}
