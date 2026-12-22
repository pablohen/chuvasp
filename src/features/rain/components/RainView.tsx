import { AppShell, Box, Center, Group, Loader, Text } from "@mantine/core";
import { useInterval } from "@mantine/hooks";
import { CloudRainIcon } from "@phosphor-icons/react";
import { ClientOnly } from "@tanstack/react-router";
import { lazy, Suspense, useMemo, useState } from "react";
import { ColorSchemeToggle } from "~/lib/color-scheme-toggle";
import { type Position, resolveNearMe } from "../near-me";
import type { RainSearch, Station } from "../schemas";
import { useNow } from "../use-now";
import { rainOf, visibleStations } from "../view";
import type { RainWindow } from "../windows";
import { MapBoundary } from "./MapNotice";
import { NearMe } from "./NearMe";
import { RainPanel } from "./RainPanel";

const RainMap = lazy(() => import("./RainMap"));

const MAP_FALLBACK = (
  <Center pos="absolute" inset={0}>
    <Loader aria-label="Carregando mapa" />
  </Center>
);
const MM = new Intl.NumberFormat("pt-BR", { maximumFractionDigits: 1 });
const NO_STATIONS: Station[] = [];

type Props = {
  search: RainSearch;
  onSearchChange: (patch: Partial<RainSearch>) => void;
};

/** The map and its panel. The window and the station live in the URL. */
export function RainView({ search, onSearchChange }: Props) {
  const w: RainWindow = search.h ?? 1;
  const { data, error, refreshFailed, loading, retry } = useNow();
  const [nowMs, setNowMs] = useState(() => Date.now());
  useInterval(() => setNowMs(Date.now()), 30_000, { autoInvoke: true });

  // Without a snapshot there are no readings, only stations.
  const all = data?.snapshotAt ? data.stations : NO_STATIONS;
  const stations = useMemo(() => visibleStations(all, w), [all, w]);
  // An id that isn't a station (an old or edited link) selects nothing.
  const selected = all.find((s) => s.id === search.station);

  const [position, setPosition] = useState<
    (Position & { nonce: number }) | null
  >(null);
  const nearMe = position && resolveNearMe(position, stations);
  const nearby = nearMe?.kind === "ok";
  const visitor = useMemo(
    () => (nearby && position && "lat" in position ? position : null),
    [nearby, position],
  );

  const valueOf = (s: Station) => {
    const mm = rainOf(s, w);
    return mm === null ? "sem dados" : `${MM.format(mm)} mm`;
  };
  const select = (id: string | undefined) => onSearchChange({ station: id });

  return (
    <AppShell header={{ height: 56 }} padding={0}>
      <AppShell.Header>
        <Group h="100%" px="md" justify="space-between">
          <Group gap={8}>
            <CloudRainIcon
              size={26}
              weight="duotone"
              color="var(--mantine-primary-color-filled)"
              aria-hidden
            />
            <Text fw={700}>ChuvaSP</Text>
          </Group>
          <ColorSchemeToggle />
        </Group>
      </AppShell.Header>
      <AppShell.Main>
        <Box
          pos="relative"
          h="calc(100dvh - var(--app-shell-header-height))"
          style={{ overflow: "hidden" }}
        >
          <ClientOnly fallback={MAP_FALLBACK}>
            <MapBoundary>
              <Suspense fallback={MAP_FALLBACK}>
                <RainMap
                  stations={stations}
                  window={w}
                  selected={selected}
                  onSelect={select}
                  visitor={visitor}
                />
              </Suspense>
            </MapBoundary>
          </ClientOnly>
          <RainPanel
            data={data}
            error={error}
            refreshFailed={refreshFailed}
            loading={loading}
            onRetry={retry}
            nowMs={nowMs}
            window={w}
            onWindowChange={(next) =>
              onSearchChange({ h: next === 1 ? undefined : next })
            }
            valueOf={valueOf}
            selected={selected?.id}
            onSelect={select}
            nearMe={
              <NearMe
                result={nearMe}
                onPosition={(p) =>
                  setPosition((old) => ({ ...p, nonce: (old?.nonce ?? 0) + 1 }))
                }
                valueOf={valueOf}
                selected={selected?.id}
                onSelect={select}
              />
            }
          />
        </Box>
      </AppShell.Main>
    </AppShell>
  );
}
