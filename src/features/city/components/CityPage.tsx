import {
  Alert,
  Anchor,
  Button,
  Group,
  Stack,
  Table,
  Text,
  Title,
  VisuallyHidden,
} from "@mantine/core";
import { WarningCircleIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import type { ReactNode } from "react";
import { type City, citySlug } from "~/features/area/cities";
import { COVERAGE, FLOODS_UNKNOWN } from "~/features/floods/text";
import {
  levelsProblem,
  NO_RISK_JUDGEMENT,
  trendText,
} from "~/features/levels/text";
import type { LevelStation, Station, Warning } from "~/features/rain/schemas";
import { rainNote, rainOf, shortName } from "~/features/rain/view";
import { DAILY_GAP, type RainWindow } from "~/features/rain/windows";
import { sortWarnings, warningPhase } from "~/features/warnings/active";
import { WarningContent } from "~/features/warnings/components/WarningList";
import { sourceProblems } from "~/features/warnings/text";
import type { CityResponse } from "../schemas";
import {
  distanceText,
  mmText,
  momentText,
  noRiverText,
  noStationText,
  NOT_COLLECTED,
  noWarningText,
  regionTitle,
  WARNINGS_UNKNOWN,
} from "../text";
import { CityMonth } from "./CityMonth";
import { LongList } from "./LongList";
import classes from "./CityPage.module.css";

const WINDOWS: RainWindow[] = [1, 6, 24];
const TOP = { verticalAlign: "top" } as const;

type SectionProps = { city: City; data: CityResponse; nowMs: number };

function Section({
  id,
  title,
  children,
}: {
  id: string;
  title: string;
  children: ReactNode;
}) {
  return (
    <Stack component="section" gap="xs" aria-labelledby={id}>
      <Title order={2} size="h4" id={id}>
        {title}
      </Title>
      {children}
    </Stack>
  );
}

/** Why what is beside it can't be trusted. */
function Problem({ children }: { children: ReactNode }) {
  return (
    <Group gap={6} wrap="nowrap" align="flex-start">
      <WarningCircleIcon
        size={18}
        weight="bold"
        style={{ flexShrink: 0, marginTop: 2 }}
        aria-hidden
      />
      <Text size="sm" fw={600}>
        {children}
      </Text>
    </Group>
  );
}

/** Whether the station can say something about the window. */
const covers = (s: Station, w: RainWindow) => w === 24 || s.gap < DAILY_GAP;

/**
 * Stations of the same name are told apart by their owner, and by their number
 * when it is the same too.
 */
function namesOf(stations: Station[]): string[] {
  const apart = (names: string[], longer: (s: Station) => string) =>
    stations.map((s, i) => {
      const name = names[i] ?? "";
      return names.indexOf(name) === names.lastIndexOf(name) ? name : longer(s);
    });
  const own = (s: Station) => shortName(s.name, s.city);
  return apart(
    apart(stations.map(own), (s) => `${own(s)} (${s.owner})`),
    (s) => `${own(s)} (${s.owner} ${s.id})`,
  );
}

/** `place` only for other cities' stations. */
type RainRow = { station: Station; name: string; place?: string };

function RainTable({
  rows,
  label,
  nowMs,
}: {
  rows: RainRow[];
  label?: string;
  nowMs: number;
}) {
  return (
    // Fixed: long names wrap instead of widening the table past the screen.
    <Table
      layout="fixed"
      maw={720}
      horizontalSpacing={4}
      verticalSpacing="xs"
      aria-label={label}
      aria-labelledby={label ? undefined : "rain"}
    >
      <Table.Thead>
        <Table.Tr>
          <Table.Th scope="col" px={0}>
            Estação
          </Table.Th>
          {WINDOWS.map((w) => (
            <Table.Th
              key={w}
              scope="col"
              className={classes.window}
              pr={0}
              ta="right"
            >
              {w} h
            </Table.Th>
          ))}
        </Table.Tr>
      </Table.Thead>
      <Table.Tbody>
        {rows.map(({ station: s, name, place }) => (
          <Table.Tr key={s.id}>
            <Table.Th scope="row" px={0} fw={400} style={TOP}>
              <Text size="sm" fw={600}>
                {name}
              </Text>
              {place && <Text size="xs">{place}</Text>}
              <Text size="xs" c="dimmed">
                Última leitura {momentText(s.lastAt, nowMs)}
                {s.gap >= DAILY_GAP && ". Envia uma leitura por dia."}
              </Text>
            </Table.Th>
            {WINDOWS.map((w) => {
              const mm = rainOf(s, w);
              return (
                <Table.Td
                  key={w}
                  className={classes.value}
                  pr={0}
                  ta="right"
                  fw={mm === null ? 400 : 600}
                  c={mm === null ? "dimmed" : undefined}
                  style={{ ...TOP, fontVariantNumeric: "tabular-nums" }}
                >
                  {covers(s, w) ? (
                    mmText(mm)
                  ) : (
                    <>
                      <span aria-hidden>–</span>
                      <VisuallyHidden>Só o total de 24 horas</VisuallyHidden>
                    </>
                  )}
                </Table.Td>
              );
            })}
          </Table.Tr>
        ))}
      </Table.Tbody>
    </Table>
  );
}

/** The most rain in 24 hours first; without data, last. */
const byRain = (a: Station, b: Station) =>
  (b.h24 ?? -1) - (a.h24 ?? -1) || a.name.localeCompare(b.name, "pt-BR");

const isSilent = (s: Station) => WINDOWS.every((w) => rainOf(s, w) === null);

/** The city's stations, or the nearest ones when it has none. */
function rainRows({ stations, nearest }: CityResponse): RainRow[] {
  const rows: { station: Station; place?: string }[] =
    stations.length > 0
      ? [...stations].sort(byRain).map((station) => ({ station }))
      : nearest.map(({ station, km }) => ({
          station,
          place: `${station.city} · ${distanceText(km)}`,
        }));
  const names = namesOf(rows.map((r) => r.station));
  return rows.map((row, i) => ({ ...row, name: names[i] ?? "" }));
}

function Rain({
  city,
  data,
  nowMs,
  refreshFailed,
}: SectionProps & { refreshFailed: boolean }) {
  const { snapshotAt, stations, nearest } = data;
  const note = rainNote(data, refreshFailed, nowMs);
  const isOwn = stations.length > 0;
  const rows = rainRows(data);
  return (
    <Section id="rain" title="Chuva acumulada nas últimas horas">
      {!snapshotAt ? (
        <Text size="sm">{NOT_COLLECTED}</Text>
      ) : (
        <>
          {!isOwn && (
            <Text size="sm">
              {noStationText(city.name, nearest.length > 0)}
            </Text>
          )}
          {note && <Problem>{note.text}</Problem>}
          {rows.length > 0 && (
            <LongList
              items={rows}
              isSilent={({ station }) => isSilent(station)}
            >
              {(part, label) => (
                <RainTable rows={part} label={label} nowMs={nowMs} />
              )}
            </LongList>
          )}
          <Text size="xs" c="dimmed">
            Última coleta {momentText(snapshotAt, nowMs)}. Medições automáticas
            de cada estação, sem validação.
            {!isOwn &&
              nearest.length > 0 &&
              ` Distâncias a partir do meio de ${city.name}.`}
          </Text>
        </>
      )}
    </Section>
  );
}

function Warnings({ city, data: { warnings }, nowMs }: SectionProps) {
  const items = sortWarnings(warnings?.items ?? [], nowMs);
  const active = items.filter((w) => warningPhase(w, nowMs) === "active");
  const upcoming = items.filter((w) => warningPhase(w, nowMs) !== "active");
  const problems = warnings
    ? sourceProblems(warnings, nowMs, city.region)
    : [WARNINGS_UNKNOWN];
  const rows = (list: Warning[], label: string) => (
    <Stack component="ul" gap="xs" m={0} p={0} aria-label={label}>
      {list.map((w) => (
        <li key={w.id} style={{ listStyle: "none" }}>
          <WarningContent
            warning={w}
            scope={city.region}
            nowMs={nowMs}
            hideArea
          />
        </li>
      ))}
    </Stack>
  );
  return (
    <Section id="warnings" title="Avisos oficiais">
      {active.length === 0 && problems.length === 0 && (
        <Text size="sm">{noWarningText(city.name)}</Text>
      )}
      {active.length > 0 && rows(active, "Avisos em vigor")}
      {upcoming.length > 0 && (
        <>
          <Title order={3} size="h6">
            Próximos avisos
          </Title>
          {rows(upcoming, "Próximos avisos")}
        </>
      )}
      {problems.map((problem) => (
        <Problem key={problem}>{problem}</Problem>
      ))}
    </Section>
  );
}

/** The rising ones first, then by name. */
const byTrend = (a: LevelStation, b: LevelStation) =>
  Number(b.trend === "rising") - Number(a.trend === "rising") ||
  shortName(a.name, a.city).localeCompare(shortName(b.name, b.city), "pt-BR");

function Rivers({ city, data: { levels }, nowMs }: SectionProps) {
  const stations = [...(levels?.stations ?? [])].sort(byTrend);
  const problem = levelsProblem(
    levels?.status ?? { lastSuccessAt: null, failing: true },
    nowMs,
  );
  return (
    <Section id="rivers" title="Nível dos rios">
      {problem && <Problem>{problem}</Problem>}
      {stations.length === 0 ? (
        !problem && <Text size="sm">{noRiverText(city.name)}</Text>
      ) : (
        <>
          {/* Before the list, which is long in the capital. */}
          <Text size="xs" c="dimmed">
            Última hora comparada às 2 anteriores. {NO_RISK_JUDGEMENT}
          </Text>
          <LongList
            items={stations}
            // Hidden, one would look like none is rising.
            keep={stations.filter((s) => s.trend === "rising").length}
          >
            {(part, label) => (
              <Stack
                component="ul"
                gap="xs"
                m={0}
                p={0}
                aria-label={label}
                aria-labelledby={label ? undefined : "rivers"}
              >
                {part.map((s) => (
                  <li key={s.id} style={{ listStyle: "none" }}>
                    <Text size="sm" fw={600}>
                      {shortName(s.name, s.city)}
                    </Text>
                    <Text size="sm">{trendText(s)}</Text>
                    <Text size="xs" c="dimmed">
                      Última leitura {momentText(s.lastAt, nowMs)}
                    </Text>
                  </li>
                ))}
              </Stack>
            )}
          </LongList>
        </>
      )}
    </Section>
  );
}

function Month({ city, data, nowMs }: SectionProps) {
  if (!data.months) return null;
  return (
    <Section id="month" title="Chuva do mês">
      <CityMonth
        withoutStation={data.stations.length === 0 ? city.name : undefined}
        rows={rainRows(data).map(({ station, name, place }) => ({
          id: station.id,
          name,
          place,
        }))}
        months={data.months}
        nowMs={nowMs}
        labelledBy="month"
      />
    </Section>
  );
}

/** Only the capital's floods are known. */
function Floods({ city }: { city: City }) {
  return (
    <Section id="floods" title="Alagamentos">
      {citySlug(city.name) === "sao-paulo" ? (
        <>
          <Text size="sm">Esta página não lista as ruas alagadas.</Text>
          <Anchor
            size="sm"
            renderRoot={(props) => <Link {...props} to="/floods" />}
          >
            Ver os alagamentos de hoje e dos outros dias
          </Anchor>
          <Text size="xs" c="dimmed">
            {COVERAGE}
          </Text>
        </>
      ) : (
        <Text size="sm">{FLOODS_UNKNOWN}</Text>
      )}
    </Section>
  );
}

/** There is nothing to show. The button stays while it tries again. */
function Failed({
  retrying,
  onRetry,
}: {
  retrying: boolean;
  onRetry: () => void;
}) {
  return (
    <Alert
      color="red"
      variant="light"
      icon={<WarningCircleIcon />}
      title="Não foi possível carregar os dados."
    >
      <Button
        size="xs"
        color="red"
        onClick={retrying ? undefined : onRetry}
        loading={retrying}
        // `loading` also disables the button, which would drop the focus.
        renderRoot={(props) => (
          <button
            {...props}
            disabled={false}
            aria-disabled={retrying || undefined}
          />
        )}
      >
        Tentar de novo
      </Button>
    </Alert>
  );
}

/** /cities/:slug: what the city's stations and the official sources say now. */
export function CityPage({
  city,
  data,
  error,
  retrying,
  onRetry,
  nowMs,
}: {
  city: City;
  data: CityResponse | undefined;
  /** With `data`, the last refresh failed. */
  error: Error | null;
  /** Without `data`, whether it is being asked for again. */
  retrying: boolean;
  onRetry: () => void;
  /** By the server's clock. */
  nowMs: number;
}) {
  return (
    <Stack gap="xl">
      <Stack gap="xs">
        <Title order={1} size="h2">
          Chuva em {city.name}
        </Title>
        <Text>{regionTitle(city.region)}</Text>
      </Stack>
      {data ? (
        <>
          <Rain
            city={city}
            data={data}
            nowMs={nowMs}
            refreshFailed={error !== null}
          />
          <Warnings city={city} data={data} nowMs={nowMs} />
          <Rivers city={city} data={data} nowMs={nowMs} />
          <Floods city={city} />
          {/* Last: it is about the past, and long in the capital. */}
          <Month city={city} data={data} nowMs={nowMs} />
        </>
      ) : (
        <Failed retrying={retrying} onRetry={onRetry} />
      )}
    </Stack>
  );
}
