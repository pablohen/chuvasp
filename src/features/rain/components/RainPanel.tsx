import {
  Alert,
  Anchor,
  Box,
  Button,
  Group,
  Paper,
  ScrollArea,
  SegmentedControl,
  SimpleGrid,
  Skeleton,
  Stack,
  Switch,
  Text,
  Title,
  UnstyledButton,
} from "@mantine/core";
import {
  ClockIcon,
  WarningCircleIcon,
  WarningIcon,
} from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { type ReactNode, useEffect, useRef } from "react";
import { AREA_COLOR, AREA_OPACITY, WHOLE_CITY } from "~/features/floods/areas";
import { FloodList } from "~/features/floods/components/FloodList";
import { FloodRow } from "~/features/floods/components/FloodRow";
import {
  AREAS_FAILED,
  AREAS_LIMIT,
  AREAS_NOTE,
  AREAS_UNKNOWN_HERE,
  NO_FLOOD_DATA,
} from "~/features/floods/text";
import { StationDetails } from "~/features/history/components/StationDetails";
import { LevelLegend } from "~/features/levels/components/LevelLegend";
import { levelsProblem } from "~/features/levels/text";
import { WarningList } from "~/features/warnings/components/WarningList";
import { warningsLine } from "~/features/warnings/text";
import { shortMoment } from "~/lib/dates";
import { type City, cityNamed, citySlug } from "~/features/area/cities";
import { RegionSelect } from "~/features/area/components/RegionSelect";
import { hasFloods, inScope, warningsAt } from "~/features/area/scope";
import { type Scope, scopePhrase } from "~/features/area/regions";
import { legend, type Scheme } from "../bands";
import type { Flood, LevelStation, NowResponse, Station } from "../schemas";
import {
  type Band,
  formatAgo,
  isFailing,
  isStale,
  rainOf,
  visibleStations,
  wettest,
} from "../view";
import type { RainWindow } from "../windows";
import { StationList } from "./StationList";

const COUNT = new Intl.NumberFormat("pt-BR");
const TOP = 10;

const areaFill = (scheme: Scheme) =>
  `rgb(${AREA_COLOR.join(" ")} / ${AREA_OPACITY[scheme]})`;

/** The map's mark for a band. */
function Swatch({ band }: { band: Band }) {
  const rain = typeof band === "number";
  return (
    <Box
      w={rain ? 12 : 8}
      h={rain ? 12 : 8}
      mx={rain ? 0 : 2}
      style={{
        flexShrink: 0,
        borderRadius: "50%",
        background: rain
          ? `var(--rain-${band})`
          : band === "dry"
            ? "var(--rain-neutral)"
            : "transparent",
        border:
          band === "silent" ? "1.5px solid var(--rain-neutral)" : undefined,
      }}
    />
  );
}

function Age({ data, nowMs }: { data: NowResponse; nowMs: number }) {
  if (!data.snapshotAt) return null;
  const at = shortMoment(new Date(data.snapshotAt));
  const ago = formatAgo(data.snapshotAt, nowMs);
  if (isStale(data.snapshotAt, nowMs))
    return (
      <Alert
        color="orange"
        variant="light"
        icon={<WarningCircleIcon />}
        title="Dados desatualizados"
      >
        A última coleta foi em {at} ({ago}). A chuva de agora pode ser outra.
      </Alert>
    );
  return (
    <Group gap={6} wrap="nowrap" c="dimmed">
      <ClockIcon size={16} aria-hidden />
      <Text size="xs" c="inherit">
        Atualizado {ago} ({at})
      </Text>
    </Group>
  );
}

/** What was chosen, above the near-me results: scrolled to when asked. */
function Chosen({
  id,
  reveal,
  children,
}: {
  id: string;
  reveal: Props["reveal"];
  children: ReactNode;
}) {
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (reveal?.above && reveal.id === id)
      ref.current?.scrollIntoView({ block: "nearest" });
  }, [reveal, id]);
  return <div ref={ref}>{children}</div>;
}

type Props = {
  data: NowResponse | undefined;
  error: Error | null;
  refreshFailed: boolean;
  loading: boolean;
  onRetry: () => void;
  nowMs: number;
  window: RainWindow;
  onWindowChange: (w: RainWindow) => void;
  valueOf: (station: Station) => string;
  selected: Station | LevelStation | undefined;
  onSelect: (id: string) => void;
  /** The near-me button and results, with something in between. */
  nearMe: (above: ReactNode) => ReactNode;
  /** Whether those results show. */
  nearOpen: boolean;
  /** From `NearMeResult`: the warnings for these are the visitor's. */
  visitorCities: string[];
  /** The chosen flood, shown above them. */
  chosenFlood: Flood | undefined;
  search: ReactNode;
  /** The city picked in the search. */
  city: City | undefined;
  /** From `cityNote`, after a city was picked in the search. */
  cityNote: string | null;
  showLevels: boolean;
  onShowLevels: (on: boolean) => void;
  showAreas: boolean;
  onShowAreas: (on: boolean) => void;
  areasFailed: boolean;
  onRetryAreas: () => void;
  /** What the lists and the warnings are limited to. */
  scope: Scope;
  onScope: (scope: Scope) => void;
  warning: string | undefined;
  onWarning: (id: string | undefined) => void;
  /** The borders the chosen warning's area needs didn't load. */
  warningAreaFailed: boolean;
  onRetryWarningArea: () => void;
  showFloods: boolean;
  onShowFloods: (on: boolean) => void;
  flood: string | undefined;
  onFlood: (id: string | undefined) => void;
  /** Lets go of `chosenFlood`, whose row then goes away. */
  onReleaseFlood: () => void;
  /**
   * What was chosen on the map or in the near-me results, and whether the
   * panel scrolls to it above those or in its own list.
   */
  reveal: { id: string; above: boolean } | null;
};

/** The map's legend. */
function Legend({
  data,
  window: w,
  showLevels,
  onShowLevels,
  nowMs,
}: Pick<Props, "window" | "showLevels" | "onShowLevels" | "nowMs"> & {
  data: NowResponse;
}) {
  return (
    <>
      <SimpleGrid cols={2} spacing="xs" verticalSpacing={4}>
        {legend(w).map(({ band, label }) => (
          <Group key={label} gap={6} wrap="nowrap">
            <Swatch band={band} />
            <Text size="xs">{label}</Text>
          </Group>
        ))}
      </SimpleGrid>

      {data.levels && (
        <Stack gap={6}>
          <Switch
            size="sm"
            label="Nível dos rios"
            checked={showLevels}
            onChange={(e) => onShowLevels(e.currentTarget.checked)}
          />
          {showLevels && <LevelLegend levels={data.levels} nowMs={nowMs} />}
        </Stack>
      )}
    </>
  );
}

/** The estimated areas need no readings, so this shows without them too. */
function AreasSwitch({
  showAreas,
  onShowAreas,
  areasFailed,
  onRetryAreas,
  scope,
}: Pick<
  Props,
  "showAreas" | "onShowAreas" | "areasFailed" | "onRetryAreas" | "scope"
>) {
  const switchRef = useRef<HTMLInputElement>(null);
  return (
    <Stack gap={6}>
      <Switch
        ref={switchRef}
        size="sm"
        label="Áreas de inundação estimadas"
        checked={showAreas}
        onChange={(e) => onShowAreas(e.currentTarget.checked)}
      />
      {/* Always there, or a screen reader may miss the message. */}
      <div role="status">
        {showAreas && areasFailed && (
          <Group gap={6} wrap="nowrap" align="flex-start">
            <WarningCircleIcon
              size={16}
              weight="bold"
              style={{ flexShrink: 0 }}
              aria-hidden
            />
            <Text size="xs" fw={600}>
              {AREAS_FAILED}
            </Text>
          </Group>
        )}
      </div>
      {showAreas && areasFailed && (
        <Button
          variant="light"
          size="xs"
          onClick={() => {
            onRetryAreas();
            // This button goes at once, and would take the focus with it.
            switchRef.current?.focus();
          }}
        >
          Carregar as áreas de novo
        </Button>
      )}
      {showAreas && (
        <Group gap={6} wrap="nowrap" align="flex-start">
          <Box
            w={16}
            h={12}
            mt={3}
            style={{
              flexShrink: 0,
              borderRadius: 2,
              background: `light-dark(${areaFill("light")}, ${areaFill("dark")})`,
            }}
          />
          <Text size="xs" c="dimmed">
            {AREAS_NOTE}
            {!WHOLE_CITY && ` ${AREAS_LIMIT}`}
            {!hasFloods(scope) && ` ${AREAS_UNKNOWN_HERE}`}
          </Text>
        </Group>
      )}
    </Stack>
  );
}

function Wettest({
  data,
  window: w,
  valueOf,
  selected,
  onSelect,
  scope,
}: Pick<Props, "window" | "valueOf" | "selected" | "onSelect" | "scope"> & {
  data: NowResponse;
}) {
  const visible = visibleStations(data.stations, w).filter((s) =>
    inScope(s.city, scope),
  );
  const silent = visible.filter((s) => rainOf(s, w) === null).length;
  const top = wettest(visible, w, TOP);
  const reporting = visible.length - silent;
  return (
    <>
      <Stack gap={4}>
        <Title order={2} size="h6">
          Onde mais choveu
        </Title>
        {top.length > 0 ? (
          <StationList
            label="Onde mais choveu"
            rows={top.map((station) => ({ station, value: valueOf(station) }))}
            selected={selected?.id}
            onSelect={onSelect}
          />
        ) : (
          <Text size="sm" c="dimmed">
            {visible.length === 0
              ? "Nenhuma estação nesta região."
              : silent === visible.length
                ? "Nenhuma estação enviou dados nesta janela."
                : "Nenhuma estação com dados registrou chuva nesta janela."}
          </Text>
        )}
      </Stack>

      {visible.length > 0 && (
        <Text size="xs" c="dimmed">
          {COUNT.format(reporting)} {reporting === 1 ? "estação" : "estações"}{" "}
          com dados e {COUNT.format(silent)} sem dados nesta janela,{" "}
          {/* "na região…", "no estado…" */}n{scopePhrase(scope)}.
        </Text>
      )}
    </>
  );
}

function CityLink({ city, mt }: { city: City; mt?: string }) {
  return (
    <Anchor
      size="sm"
      display="block"
      mt={mt}
      // On hover, a preload would tell the server which city.
      renderRoot={(p) => (
        <Link
          {...p}
          to="/cities/$slug"
          params={{ slug: citySlug(city.name) }}
          preload={false}
        />
      )}
    >
      Ver a página de {city.name}
    </Anchor>
  );
}

/** Controls and lists, floating over the map (bottom sheet on phones). */
export function RainPanel({
  data,
  error,
  refreshFailed,
  loading,
  onRetry,
  nowMs,
  window: w,
  onWindowChange,
  search,
  city,
  cityNote,
  nearMe,
  nearOpen,
  visitorCities,
  chosenFlood,
  scope,
  onScope,
  warning,
  onWarning,
  warningAreaFailed,
  onRetryWarningArea,
  showFloods,
  onShowFloods,
  flood,
  onFlood,
  onReleaseFlood,
  reveal,
  selected,
  onSelect,
  valueOf,
  showLevels,
  onShowLevels,
  ...areas
}: Props) {
  const levelNote =
    data?.levels && selected && "trend" in selected
      ? levelsProblem(data.levels.status, nowMs)
      : null;
  const stationCity = selected && cityNamed(selected.city);
  const warningsRef = useRef<HTMLElement>(null);
  const toWarnings =
    nearOpen && data?.warnings
      ? warningsLine(
          {
            ...data.warnings,
            items: warningsAt(data.warnings.items, visitorCities),
          },
          nowMs,
          scope,
        )
      : null;
  const above = [
    toWarnings && (
      <UnstyledButton
        key="warnings"
        py={6}
        onClick={() => {
          warningsRef.current?.focus({ preventScroll: true });
          warningsRef.current?.scrollIntoView({ block: "start" });
        }}
      >
        <Group gap={6} wrap="nowrap" align="flex-start">
          <WarningIcon
            size={18}
            weight="bold"
            style={{ flexShrink: 0 }}
            aria-hidden
          />
          <Text size="sm" fw={600}>
            {toWarnings}{" "}
            <Text span inherit td="underline">
              Ver avisos
            </Text>
          </Text>
        </Group>
      </UnstyledButton>
    ),
    selected && (
      <Chosen key="station" id={selected.id} reveal={reveal}>
        <StationDetails station={selected}>
          {/* Never beside what is near the visitor. */}
          {stationCity && !nearOpen && stationCity !== city && (
            <CityLink city={stationCity} />
          )}
        </StationDetails>
      </Chosen>
    ),
    // With the layer on, its legend says so.
    levelNote && !showLevels && (
      <Text key="level" size="xs" fw={600}>
        {levelNote}
      </Text>
    ),
    // Otherwise its row in the list shows it.
    (nearOpen || !hasFloods(scope)) && chosenFlood && (
      <Chosen key="flood" id={chosenFlood.id} reveal={reveal}>
        <Title order={2} size="h6">
          Alagamento escolhido
        </Title>
        <FloodRow
          flood={chosenFlood}
          nowMs={nowMs}
          selected
          onSelect={onReleaseFlood}
        />
      </Chosen>
    ),
  ].filter(Boolean);
  /** With readings to show. */
  const full = !error && data?.snapshotAt ? data : undefined;
  return (
    <Paper
      shadow="md"
      radius={0}
      pos="absolute"
      left={{ base: 0, sm: 16 }}
      right={{ base: 0, sm: "auto" }}
      top={{ base: "auto", sm: 16 }}
      bottom={{ base: 0, sm: "auto" }}
      w={{ base: "100%", sm: 340 }}
      style={{ zIndex: 2, borderRadius: "var(--mantine-radius-md)" }}
      aria-busy={loading}
    >
      <ScrollArea.Autosize
        scrollbars="y"
        // Long names truncate instead of widening the panel.
        styles={{ content: { minWidth: 0, width: "100%" } }}
        mah={{
          base: "45dvh",
          sm: "calc(100dvh - var(--app-shell-header-height) - 32px)",
        }}
      >
        <Stack gap="sm" p="md">
          <Title order={1} size="h5">
            Chuva em São Paulo
          </Title>

          {error ? (
            <Alert
              color="red"
              variant="light"
              icon={<WarningCircleIcon />}
              title="Não foi possível carregar os dados."
            >
              <Button size="xs" color="red" onClick={onRetry} loading={loading}>
                Tentar de novo
              </Button>
            </Alert>
          ) : !data ? (
            <Skeleton h={120} aria-label="Carregando dados" />
          ) : !data.snapshotAt ? (
            <Text size="sm">Aguardando a primeira coleta de dados.</Text>
          ) : (
            <>
              {search}
              <div>
                <RegionSelect scope={scope} onScope={onScope} />
                {/* Always there, or a screen reader may miss the message. */}
                <div role="status">
                  {cityNote && (
                    <Text size="sm" fw={600} mt="xs">
                      {cityNote}
                    </Text>
                  )}
                </div>
                {/* Never beside what is near the visitor. */}
                {city && !nearOpen && <CityLink city={city} mt="xs" />}
              </div>
              {nearMe(above.length > 0 && <Stack gap="sm">{above}</Stack>)}
              {data.warnings && (
                <section
                  ref={warningsRef}
                  tabIndex={-1}
                  aria-label="Avisos oficiais"
                >
                  <WarningList
                    warnings={data.warnings}
                    nowMs={nowMs}
                    selected={warning}
                    onSelect={onWarning}
                    scope={scope}
                    onScope={(next) => {
                      // Its button goes at once, and would take the focus.
                      warningsRef.current?.focus({ preventScroll: true });
                      onScope(next);
                    }}
                    visitorCities={visitorCities}
                  />
                  {/* Always there, or a screen reader may miss the message. */}
                  <div role="status">
                    {warning && warningAreaFailed && (
                      <Text size="xs" fw={600}>
                        Não foi possível mostrar a área do aviso.
                      </Text>
                    )}
                  </div>
                  {warning && warningAreaFailed && (
                    <Button
                      variant="light"
                      size="xs"
                      mt={4}
                      onClick={() => {
                        onRetryWarningArea();
                        // This button goes at once, and would take the focus.
                        warningsRef.current?.focus({ preventScroll: true });
                      }}
                    >
                      Tentar de novo
                    </Button>
                  )}
                </section>
              )}
              {data.floods && !hasFloods(scope) && (
                <Text size="sm" c="dimmed">
                  {NO_FLOOD_DATA}
                </Text>
              )}
              {data.floods && hasFloods(scope) && (
                <FloodList
                  floods={data.floods}
                  nowMs={nowMs}
                  shown={showFloods}
                  onShown={onShowFloods}
                  selected={flood}
                  onSelect={onFlood}
                  reveal={reveal?.above ? null : reveal}
                />
              )}
              <Age data={data} nowMs={nowMs} />
              {isFailing(data, refreshFailed) && (
                <Group gap={6} wrap="nowrap">
                  <WarningCircleIcon size={16} weight="bold" aria-hidden />
                  <Text size="xs" fw={600}>
                    A última atualização falhou. Mostrando os dados de{" "}
                    {formatAgo(data.snapshotAt, nowMs)}.
                  </Text>
                </Group>
              )}
              <SegmentedControl
                fullWidth
                size="xs"
                value={String(w)}
                onChange={(v) => onWindowChange(Number(v) as RainWindow)}
                data={[
                  { value: "1", label: "1 h" },
                  { value: "6", label: "6 h" },
                  { value: "24", label: "24 h" },
                ]}
                aria-label="Chuva acumulada nas últimas"
              />
              <Legend
                data={data}
                window={w}
                nowMs={nowMs}
                showLevels={showLevels}
                onShowLevels={onShowLevels}
              />
            </>
          )}
          <AreasSwitch {...areas} scope={scope} />
          {full && (
            <Wettest
              data={full}
              window={w}
              valueOf={valueOf}
              selected={selected}
              onSelect={onSelect}
              scope={scope}
            />
          )}

          <Text size="xs" c="dimmed">
            Medições automáticas, sem validação. Este site não é um serviço de
            emergência. Defesa Civil: 199.
          </Text>
        </Stack>
      </ScrollArea.Autosize>
    </Paper>
  );
}
