import {
  Anchor,
  Box,
  Center,
  Group,
  Loader,
  Stack,
  Text,
  Title,
} from "@mantine/core";
import { ArrowLeftIcon, ArrowRightIcon } from "@phosphor-icons/react";
import { CatchBoundary, ClientOnly, Link } from "@tanstack/react-router";
import { lazy, Suspense, useMemo, useRef, useState } from "react";
import type { Flood } from "~/features/rain/schemas";
import { dayOf, isUnsettled, readEarly } from "../days";
import type { FloodDayResponse } from "../history-schemas";
import {
  dayText,
  floodsOfDay,
  floodsText,
  neighbours,
  NONE,
  NOT_LISTED,
  openBeforeText,
  READ_EARLY,
  readText,
  UNREAD,
  UNREAD_MEANING,
} from "../history-text";
import { FLOOD_ICONS, type FloodIcon, floodIconOf } from "../icons";
import {
  activeText,
  COVERAGE,
  floodRainText,
  floodsProblem,
  ICON_LABELS,
  LINE_MEANING,
  noEndText,
  RAIN_NOT_READ,
  RAIN_NOTE,
  unplacedText,
} from "../text";
import classes from "./FloodDay.module.css";
import { FloodMark } from "./FloodMark";
import { FloodRow } from "./FloodRow";
import { groupFloods } from "./floods";
import { LoadState } from "./LoadState";

const FloodMap = lazy(() => import("./FloodMap"));

const MAP_FALLBACK = (
  <Center h="100%">
    <Loader aria-label="Carregando mapa" />
  </Center>
);

function OtherDays({ day, nowMs }: { day: string; nowMs: number }) {
  const { before, after } = neighbours(day, nowMs);
  const link = (to: string, label: string, back: boolean) => (
    <Anchor
      size="sm"
      py={6}
      renderRoot={(props) => (
        <Link
          {...props}
          to="/floods/$day"
          params={{ day: to }}
          aria-label={`${label}: ${dayText(to)}`}
        />
      )}
    >
      <Group gap={6} wrap="nowrap">
        {back && <ArrowLeftIcon size={16} aria-hidden />}
        {dayText(to)}
        {!back && <ArrowRightIcon size={16} aria-hidden />}
      </Group>
    </Anchor>
  );
  return (
    <Group component="nav" justify="space-between" aria-label="Outros dias">
      {before ? link(before, "Dia anterior", true) : <span />}
      {after && link(after, "Dia seguinte", false)}
    </Group>
  );
}

/** The marks this day has, in words. */
function Legend({ floods, nowMs }: { floods: Flood[]; nowMs: number }) {
  const placed = floods.filter((f) => f.place.precision !== "none");
  const has = (icon: FloodIcon, street: boolean) =>
    placed.some(
      (f) =>
        floodIconOf(f, nowMs) === icon &&
        (f.place.precision === "street") === street,
    );
  return (
    <>
      <Group gap="md">
        {[...FLOOD_ICONS]
          .reverse()
          .map((icon) => ({
            icon,
            forms: [false, true].filter((street) => has(icon, street)),
          }))
          .filter(({ forms }) => forms.length > 0)
          .map(({ icon, forms }) => (
            <Group key={icon} gap={6} wrap="nowrap">
              {forms.map((street) => (
                <FloodMark key={String(street)} icon={icon} street={street} />
              ))}
              <Text size="xs">{ICON_LABELS[icon]}</Text>
            </Group>
          ))}
      </Group>
      {placed.some((f) => f.place.precision === "street") && (
        <Text size="xs" c="dimmed">
          {LINE_MEANING}
        </Text>
      )}
    </>
  );
}

function Floods({
  day,
  items,
  rain,
  nowMs,
}: {
  day: string;
  items: Flood[];
  rain: FloodDayResponse["rain"];
  nowMs: number;
}) {
  const { floods, atMs } = useMemo(
    () => floodsOfDay(day, items, nowMs),
    [day, items, nowMs],
  );
  const { active, unknown, ended } = useMemo(
    () => groupFloods(floods, atMs),
    [floods, atMs],
  );
  const [selectedId, setSelectedId] = useState<string>();
  const selected = floods.find((f) => f.id === selectedId);
  const rowsRef = useRef(new Map<string, HTMLLIElement>());
  const unplaced = floods.filter((f) => f.place.precision === "none").length;

  const rainText = ({ id, place: { precision } }: Flood) => {
    const near = rain?.[id];
    return near && precision !== "none"
      ? floodRainText(near, precision)
      : undefined;
  };
  // Today's and yesterday's isn't read yet, by design: nothing to say.
  const rainNote = floods.some(rainText)
    ? RAIN_NOTE
    : rain || isUnsettled(day, nowMs)
      ? null
      : RAIN_NOT_READ;

  const group = (list: Flood[], title: string) =>
    list.length > 0 && (
      <Stack component="section" gap={4} aria-label={title}>
        <Title order={2} size="h5">
          {title}
        </Title>
        <Stack component="ul" gap={0} m={0} px={6}>
          {list.map((f) => (
            <li
              key={f.id}
              style={{ listStyle: "none" }}
              ref={(row) => {
                if (row) rowsRef.current.set(f.id, row);
                return () => {
                  rowsRef.current.delete(f.id);
                };
              }}
            >
              <FloodRow
                flood={f}
                nowMs={atMs}
                selected={f.id === selected?.id}
                onSelect={setSelectedId}
                rain={rainText(f)}
              />
            </li>
          ))}
        </Stack>
      </Stack>
    );
  return (
    <div className={classes.layout}>
      {unplaced < floods.length && (
        <div className={classes.map}>
          <Box
            pos="relative"
            h="100%"
            bg="var(--mantine-color-default-hover)"
            style={{
              overflow: "hidden",
              borderRadius: "var(--mantine-radius-md)",
            }}
          >
            <ClientOnly fallback={MAP_FALLBACK}>
              <CatchBoundary
                getResetKey={() => day}
                errorComponent={() => (
                  <Text size="sm" p="md">
                    O mapa não funciona neste navegador. Os alagamentos
                    continuam na lista.
                  </Text>
                )}
              >
                <Suspense fallback={MAP_FALLBACK}>
                  <FloodMap
                    floods={floods}
                    nowMs={atMs}
                    selected={selected}
                    onSelect={(id) => {
                      setSelectedId(id);
                      rowsRef.current
                        .get(id)
                        ?.scrollIntoView({ block: "nearest" });
                    }}
                  />
                </Suspense>
              </CatchBoundary>
            </ClientOnly>
          </Box>
        </div>
      )}
      <Stack gap="md" pt="xs">
        <Stack gap={6}>
          <Text fw={600}>{floodsText(floods.length)} no dia</Text>
          <Legend floods={floods} nowMs={atMs} />
          {unplaced > 0 && (
            <Text size="xs" fw={600}>
              {unplacedText(unplaced)}
            </Text>
          )}
          {rainNote && (
            <Text size="xs" c="dimmed">
              {rainNote}
            </Text>
          )}
        </Stack>
        {group(active, activeText(active.length))}
        {group(unknown, noEndText(unknown, atMs))}
        {group(
          ended,
          `${floodsText(ended.length)} ${ended.length === 1 ? "encerrado" : "encerrados"}`,
        )}
      </Stack>
    </div>
  );
}

function Read({
  day,
  data: { readAt, items, rain, openBefore = 0 },
  nowMs,
}: {
  day: string;
  data: FloodDayResponse;
  nowMs: number;
}) {
  const today = day === dayOf(nowMs);
  const { before } = neighbours(day, nowMs);
  const older = today && openBefore > 0 && before && (
    <Anchor
      fw={600}
      renderRoot={(props) => (
        <Link {...props} to="/floods/$day" params={{ day: before }} />
      )}
    >
      {openBeforeText(openBefore)}
    </Anchor>
  );
  if (!readAt)
    return (
      <>
        <div>
          <Text fw={600}>{UNREAD}</Text>
          <Text size="sm">{UNREAD_MEANING}</Text>
        </div>
        {older}
      </>
    );
  const problem = today
    ? floodsProblem({ lastSuccessAt: readAt, failing: false }, nowMs)
    : readEarly(day, readAt)
      ? READ_EARLY
      : null;
  return (
    <>
      <div>
        <Text size="xs" c="dimmed">
          {readText(readAt)}
        </Text>
        {problem && (
          <Text size="sm" fw={600}>
            {problem}
          </Text>
        )}
      </div>
      {older}
      {items.length > 0 ? (
        // A new day gets a new map, around its own floods.
        <Floods key={day} day={day} items={items} rain={rain} nowMs={nowMs} />
      ) : (
        // With an old read of today, nobody knows. And beside yesterday's open
        // floods, it would sound as if there were none now.
        !(today && problem) && !older && <Text fw={600}>{NONE}</Text>
      )}
    </>
  );
}

/** /floods/:day: the day's floods, on a map and in a list. */
export function FloodDay({
  day,
  data,
  error,
  onRetry,
  nowMs,
}: {
  day: string;
  data: FloodDayResponse | undefined;
  error: Error | null;
  onRetry: () => void;
  nowMs: number;
}) {
  return (
    <Stack gap="md">
      <OtherDays day={day} nowMs={nowMs} />
      <Stack gap="xs">
        <Title order={1} size="h2">
          Alagamentos em {dayText(day, "long")}
        </Title>
        <Text>
          {COVERAGE} {NOT_LISTED}
        </Text>
        <Anchor
          size="sm"
          renderRoot={(props) => <Link {...props} to="/floods" />}
        >
          Ver o histórico de alagamentos
        </Anchor>
      </Stack>
      {data ? (
        <Read day={day} data={data} nowMs={nowMs} />
      ) : (
        <LoadState error={error} onRetry={onRetry} />
      )}
    </Stack>
  );
}
