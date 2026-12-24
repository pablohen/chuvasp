import { AppShell, Box, Center, Loader } from "@mantine/core";
import { useInterval } from "@mantine/hooks";
import { ClientOnly } from "@tanstack/react-router";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { floodBounds, groupFloods } from "~/features/floods/components/floods";
import {
  floodsProblem,
  floodsProblemSpoken,
  noFloodsText,
} from "~/features/floods/text";
import { SearchBox } from "~/features/search/components/SearchBox";
import { warningPhase } from "~/features/warnings/active";
import { type Bounds, CITIES, scopeBounds } from "~/features/area/cities";
import { DEFAULT_SCOPE, type Scope } from "~/features/area/regions";
import { panelScope } from "~/features/area/scope";
import { type CityShapes, loadCityShapes } from "~/features/area/shapes";
import { AppHeader } from "~/lib/app-header";
import { type Position, resolveNearMe } from "../near-me";
import {
  cityNote,
  type SearchItem,
  searchItems,
  stationPatch,
} from "~/features/search/match";
import type { Flood, LevelStation, RainSearch, Station } from "../schemas";
import { useNow } from "../use-now";
import { rainNote, rainOf, visibleStations } from "../view";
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
const NO_LEVELS: LevelStation[] = [];
const NO_FLOODS: Flood[] = [];
/** Close enough to read the names of the streets. */
const FLOOD_ZOOM = 15;

type VisitorView = {
  nonce: number;
  shapes: CityShapes | null;
  /** From `NearMeResult` when it was asked: a refresh must not move the map. */
  far: boolean;
};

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
  const allLevels = data?.levels?.stations ?? NO_LEVELS;
  const floodItems = data?.floods?.items ?? NO_FLOODS;
  const allFloods = useMemo(() => {
    const { active, unknown, ended } = groupFloods(floodItems, nowMs);
    return [...active, ...unknown, ...ended];
  }, [floodItems, nowMs]);
  const flood = allFloods.find((f) => f.id === search.flood);
  // Choosing one lets go of the other; an edited link may have both.
  const stationId = flood ? undefined : search.station;
  const selectedLevel = allLevels.find((s) => s.id === stationId);
  const selected = all.find((s) => s.id === stationId) ?? selectedLevel;
  // A link to a level station shows it even with the layer off.
  const levels = useMemo(
    () =>
      search.levels ? allLevels : selectedLevel ? [selectedLevel] : NO_LEVELS,
    [search.levels, allLevels, selectedLevel],
  );
  const warning = data?.warnings?.items.find(
    (item) =>
      item.id === search.warning && warningPhase(item, nowMs) !== "ended",
  );
  const warningId = warning?.id;
  const [shapes, setShapes] = useState<CityShapes | null>(null);
  const [shapesFailed, setShapesFailed] = useState(false);
  const [shapesAttempt, setShapesAttempt] = useState(0);
  useEffect(() => {
    if (!warningId || shapes) return;
    let gone = false;
    setShapesFailed(false);
    loadCityShapes().then(
      (loaded) => gone || setShapes(loaded),
      () => gone || setShapesFailed(true),
    );
    return () => {
      gone = true;
    };
  }, [warningId, shapes, shapesAttempt]);
  const items = useMemo(() => searchItems(all, allLevels), [all, allLevels]);
  const [focus, setFocus] = useState<{
    bounds: Bounds;
    nonce: number;
    maxZoom?: number;
  } | null>(null);
  // A link to a flood shows it even with the layer off.
  const floods = useMemo(
    () => (search.floods === false ? (flood ? [flood] : NO_FLOODS) : allFloods),
    [search.floods, flood, allFloods],
  );
  // The map goes to a flood when it is chosen, never because of a refresh.
  const showFlood = (f: Flood | undefined) => {
    const bounds = f && floodBounds(f);
    if (bounds)
      setFocus((old) => ({
        bounds,
        nonce: (old?.nonce ?? 0) + 1,
        maxZoom: FLOOD_ZOOM,
      }));
  };
  // Set by whoever wants the panel to scroll; any other choice clears it.
  const [reveal, setReveal] = useState(
    search.flood ? { id: search.flood, above: false } : null,
  );
  const selectFlood = (id: string | undefined, scroll?: { above: boolean }) => {
    setReveal(id && scroll ? { id, ...scroll } : null);
    showFlood(allFloods.find((f) => f.id === id));
    onSearchChange({ flood: id, ...(id && { station: undefined }) });
  };
  // A link's flood, when the first response arrives. Deliberately only then: if
  // a later one brings it, zooming would be a refresh moving the map.
  const opened = useRef(false);
  useEffect(() => {
    if (!data || opened.current) return;
    opened.current = true;
    showFlood(flood);
  });
  const goTo = (bounds: Bounds) =>
    setFocus((old) => ({ bounds, nonce: (old?.nonce ?? 0) + 1 }));
  /** The city picked in the search, until something else is chosen. */
  const [city, setCity] = useState<string | null>(null);
  /** Raised to drop an answer that "Perto de mim" still awaits. */
  const [nearCancel, setNearCancel] = useState(0);
  const pick = (item: SearchItem) => {
    setNearCancel((n) => n + 1);
    setReveal(null);
    setCity(null);
    if (item.kind === "city") {
      const found = CITIES.get(item.code);
      if (!found) return;
      setScope(found.region);
      goTo(found.bounds);
      setCity(item.code);
      return;
    }
    // Already open, so the URL won't change: go back to it.
    if (selected && item.id === selected.id) {
      const { lon, lat } = selected;
      goTo([lon, lat, lon, lat]);
    }
    onSearchChange({ ...stationPatch(item), flood: undefined });
  };

  const [areasFailed, setAreasFailed] = useState(false);
  const [areasAttempt, setAreasAttempt] = useState(0);

  const [position, setPosition] = useState<(Position & VisitorView) | null>(
    null,
  );
  const nearMe =
    position &&
    resolveNearMe(position, stations, position.shapes, allFloods, nowMs);
  const scope = panelScope(search.region, nearMe);
  const setScope = (next: Scope) => {
    // By hand: the region is no longer the visitor's.
    setPosition(null);
    setNearCancel((n) => n + 1);
    setCity(null);
    goTo(scopeBounds(next));
    onSearchChange({ region: next === DEFAULT_SCOPE ? undefined : next });
  };
  const nearby = nearMe?.kind === "ok";
  const visitor = useMemo(
    () => (nearby && position && "lat" in position ? position : null),
    [nearby, position],
  );

  const valueOf = (s: Station) => {
    const mm = rainOf(s, w);
    return mm === null ? "sem dados" : `${MM.format(mm)} mm`;
  };
  const select = (id: string | undefined, scroll?: { above: boolean }) => {
    setReveal(id && scroll ? { id, ...scroll } : null);
    if (id) setCity(null);
    onSearchChange({ station: id, ...(id && { flood: undefined }) });
  };
  const nearButton = useRef<HTMLButtonElement>(null);

  return (
    <AppShell header={{ height: 56 }} padding={0}>
      <AppHeader />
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
                  initialBounds={scopeBounds(search.region ?? DEFAULT_SCOPE)}
                  stations={stations}
                  window={w}
                  levels={levels}
                  selected={selected}
                  onSelect={(id) => select(id)}
                  floods={floods}
                  selectedFlood={flood?.id}
                  onSelectFlood={(id) => selectFlood(id, { above: nearby })}
                  nowMs={nowMs}
                  warning={warning}
                  shapes={shapes}
                  areas={search.areas ?? false}
                  areasAttempt={areasAttempt}
                  onAreasFailed={setAreasFailed}
                  focus={focus}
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
            selected={selected}
            onSelect={(id) => select(id)}
            search={<SearchBox items={items} onPick={pick} />}
            city={city ? CITIES.get(city) : undefined}
            cityNote={city && cityNote(city, all, w)}
            showLevels={search.levels ?? false}
            onShowLevels={(on) =>
              onSearchChange({ levels: on ? true : undefined })
            }
            showAreas={search.areas ?? false}
            onShowAreas={(on) =>
              onSearchChange({ areas: on ? true : undefined })
            }
            areasFailed={areasFailed}
            onRetryAreas={() => setAreasAttempt((n) => n + 1)}
            scope={scope}
            onScope={setScope}
            warning={warning?.id}
            onWarning={(id) => onSearchChange({ warning: id })}
            warningAreaFailed={shapesFailed}
            onRetryWarningArea={() => {
              setShapesFailed(false);
              setShapesAttempt((n) => n + 1);
            }}
            showFloods={search.floods !== false}
            onShowFloods={(on) =>
              onSearchChange({ floods: on ? undefined : false })
            }
            flood={flood?.id}
            onFlood={(id) => selectFlood(id)}
            onReleaseFlood={() => {
              // Its row goes away, and would take the focus with it.
              nearButton.current?.focus();
              selectFlood(undefined);
            }}
            reveal={reveal}
            nearOpen={nearby}
            visitorCities={nearMe?.kind === "ok" ? nearMe.cities : []}
            chosenFlood={flood}
            nearMe={(above) => (
              <NearMe
                above={above}
                buttonRef={nearButton}
                window={w}
                rainNote={data ? rainNote(data, refreshFailed, nowMs) : null}
                onClose={() => setPosition(null)}
                cancel={nearCancel}
                result={nearMe}
                onPosition={(p, shapes) => {
                  setCity(null);
                  const found = resolveNearMe(p, stations, shapes);
                  const far = found.kind === "ok" && found.far;
                  setPosition((old) => ({
                    ...p,
                    shapes,
                    far,
                    nonce: (old?.nonce ?? 0) + 1,
                  }));
                }}
                valueOf={valueOf}
                selected={selected?.id}
                onSelect={(id) => select(id, { above: true })}
                nowMs={nowMs}
                floodTexts={
                  data?.floods && {
                    problem: floodsProblem(data.floods.status, nowMs),
                    spoken: floodsProblemSpoken(data.floods.status, nowMs),
                    none: noFloodsText(data.floods.status, allFloods, nowMs),
                  }
                }
                selectedFlood={flood?.id}
                onSelectFlood={(id) => selectFlood(id, { above: true })}
              />
            )}
          />
        </Box>
      </AppShell.Main>
    </AppShell>
  );
}
