import { Group, SimpleGrid, Stack, Text } from "@mantine/core";
import type { NowResponse } from "~/features/rain/schemas";
import { formatAgo, isStale } from "~/features/rain/view";
import { ICON_POINTS, type LevelIcon } from "../icons";
import { TREND_LABEL } from "../text";

const ICONS: LevelIcon[] = ["rising", "steady", "falling", "none"];

/** The map's level marks, and how old they are when that matters. */
export function LevelLegend({
  levels: { status },
  nowMs,
}: {
  levels: NonNullable<NowResponse["levels"]>;
  nowMs: number;
}) {
  return (
    <Stack gap={4}>
      <SimpleGrid cols={2} spacing="xs" verticalSpacing={4}>
        {ICONS.map((icon) => (
          <Group key={icon} gap={6} wrap="nowrap">
            <svg width={14} height={14} viewBox="0 0 24 24" aria-hidden>
              <polygon
                points={ICON_POINTS[icon].map((p) => p.join(",")).join(" ")}
                fill={icon === "none" ? "none" : "var(--level-line)"}
                stroke="var(--level-line)"
                strokeWidth={icon === "none" ? 3 : 0}
              />
            </svg>
            <Text size="xs">{TREND_LABEL[icon]}</Text>
          </Group>
        ))}
      </SimpleGrid>
      <Text size="xs" c="dimmed">
        Última hora comparada às 2 anteriores. Não indica risco de
        transbordamento.
      </Text>
      {(status.failing || isStale(status.lastSuccessAt, nowMs)) && (
        <Text size="xs" fw={600}>
          {status.lastSuccessAt
            ? `Níveis desatualizados: última consulta ${formatAgo(status.lastSuccessAt, nowMs)}.`
            : "Não foi possível consultar os níveis agora."}
        </Text>
      )}
    </Stack>
  );
}
