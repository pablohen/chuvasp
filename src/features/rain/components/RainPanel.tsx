import {
  Alert,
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
} from "@mantine/core";
import { ClockIcon, WarningCircleIcon } from "@phosphor-icons/react";
import type { ReactNode } from "react";
import { FloodList } from "~/features/floods/components/FloodList";
import { StationDetails } from "~/features/history/components/StationDetails";
import { LevelLegend } from "~/features/levels/components/LevelLegend";
import { levelsProblem } from "~/features/levels/text";
import { WarningList } from "~/features/warnings/components/WarningList";
import { shortMoment } from "~/lib/dates";
import { legend } from "../bands";
import type { LevelStation, NowResponse, Station } from "../schemas";
import {
  type Band,
  formatAgo,
  isStale,
  rainOf,
  visibleStations,
  wettest,
} from "../view";
import type { RainWindow } from "../windows";
import { StationList } from "./StationList";

const COUNT = new Intl.NumberFormat("pt-BR");
const TOP = 10;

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
  nearMe: ReactNode;
  search: ReactNode;
  showLevels: boolean;
  onShowLevels: (on: boolean) => void;
  warning: string | undefined;
  onWarning: (id: string | undefined) => void;
  showFloods: boolean;
  onShowFloods: (on: boolean) => void;
  flood: string | undefined;
  onFlood: (id: string | undefined) => void;
  /** The flood tapped on the map; see `FloodList`. */
  revealFlood: { id: string } | null;
};

function Readings({
  data,
  window: w,
  valueOf,
  selected,
  onSelect,
  nearMe,
  showLevels,
  onShowLevels,
  nowMs,
}: Pick<
  Props,
  | "window"
  | "valueOf"
  | "selected"
  | "onSelect"
  | "nearMe"
  | "showLevels"
  | "onShowLevels"
  | "nowMs"
> & {
  data: NowResponse;
}) {
  const visible = visibleStations(data.stations, w);
  const silent = visible.filter((s) => rainOf(s, w) === null).length;
  const top = wettest(visible, w, TOP);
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

      {nearMe}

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
            {silent === visible.length
              ? "Nenhuma estação enviou dados nesta janela."
              : "Nenhuma estação com dados registrou chuva nesta janela."}
          </Text>
        )}
      </Stack>

      <Text size="xs" c="dimmed">
        {COUNT.format(visible.length - silent)} estações com dados e{" "}
        {COUNT.format(silent)} sem dados nesta janela.
      </Text>
    </>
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
  warning,
  onWarning,
  showFloods,
  onShowFloods,
  flood,
  onFlood,
  revealFlood,
  ...readings
}: Props) {
  const levelNote =
    data?.levels && readings.selected && "trend" in readings.selected
      ? levelsProblem(data.levels.status, nowMs)
      : null;
  const failing = refreshFailed || data?.sources.some((s) => s.failing);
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
            Chuva na Grande São Paulo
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
              {readings.selected && (
                <StationDetails station={readings.selected} />
              )}
              {/* With the layer on, its legend says so. */}
              {levelNote && !readings.showLevels && (
                <Text size="xs" fw={600}>
                  {levelNote}
                </Text>
              )}
              {data.warnings && (
                <WarningList
                  warnings={data.warnings}
                  nowMs={nowMs}
                  selected={warning}
                  onSelect={onWarning}
                />
              )}
              {data.floods && (
                <FloodList
                  floods={data.floods}
                  nowMs={nowMs}
                  shown={showFloods}
                  onShown={onShowFloods}
                  selected={flood}
                  onSelect={onFlood}
                  reveal={revealFlood}
                />
              )}
              <Age data={data} nowMs={nowMs} />
              {failing && (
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
              <Readings data={data} window={w} nowMs={nowMs} {...readings} />
            </>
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
