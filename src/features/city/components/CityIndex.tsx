import { Anchor, Box, Text, TextInput, Title } from "@mantine/core";
import { MagnifyingGlassIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { memo, useDeferredValue, useState } from "react";
import { CITIES, citySlug } from "~/features/area/cities";
import { REGIONS } from "~/features/area/regions";
import { isCityMatch } from "~/features/search/match";

const LABEL = "Buscar cidade";

const GROUPS = REGIONS.map((region) => ({
  ...region,
  cities: [...CITIES.values()]
    .filter((c) => c.region === region.slug)
    .toSorted((a, b) => a.name.localeCompare(b.name, "pt-BR")),
}));

/** The cities that match, by region. */
export const CityGroups = memo(function CityGroups({
  query,
}: {
  query: string;
}) {
  const groups = GROUPS.map((group) => ({
    ...group,
    cities: group.cities.filter((c) => isCityMatch(c.name, query)),
  })).filter((group) => group.cities.length > 0);

  return (
    <>
      <Text role="status" size="sm" style={{ overflowWrap: "anywhere" }}>
        {groups.length === 0 &&
          `Nenhuma cidade encontrada para "${query.trim()}".`}
      </Text>
      {groups.map(({ slug, name, cities }) => (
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
    </>
  );
});

/** Every city, with a box that filters them. The text never leaves the browser. */
export function CityIndex() {
  const [query, setQuery] = useState("");
  // Typing stays quick while the 645 links catch up.
  const shown = useDeferredValue(query);
  return (
    <>
      <TextInput
        // "md" has 16px text: iOS zooms the page on anything smaller.
        size="md"
        maw={420}
        styles={{ input: { minHeight: 44 } }}
        leftSection={<MagnifyingGlassIcon size={18} aria-hidden />}
        aria-label={LABEL}
        placeholder={LABEL}
        autoComplete="off"
        spellCheck={false}
        value={query}
        onChange={(event) => setQuery(event.currentTarget.value)}
      />
      <CityGroups query={shown} />
    </>
  );
}
