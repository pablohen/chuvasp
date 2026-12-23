import { Group, Stack, Text, Title, UnstyledButton } from "@mantine/core";
import {
  WarningCircleIcon,
  WarningIcon,
  WarningOctagonIcon,
} from "@phosphor-icons/react";
import type { NowResponse, Warning } from "~/features/rain/schemas";
import { sortWarnings, warningPhase } from "../active";
import { areaText, SOURCE_NAMES, sourceProblems, timesText } from "../text";

/** Shape and colour both change; the severity is also always in words. */
const SEVERITY = {
  1: { Icon: WarningCircleIcon, color: "var(--warning-1, #a16207)" },
  2: { Icon: WarningIcon, color: "var(--warning-2, #d9480f)" },
  3: { Icon: WarningOctagonIcon, color: "var(--warning-3, #e03131)" },
} as const;

function WarningRow({
  warning: w,
  nowMs,
  selected,
  onSelect,
}: {
  warning: Warning;
  nowMs: number;
  selected: boolean;
  onSelect: (id: string | undefined) => void;
}) {
  const { Icon, color } = SEVERITY[w.severity];
  return (
    <UnstyledButton
      w="100%"
      py={5}
      px={6}
      mx={-6}
      onClick={() => onSelect(selected ? undefined : w.id)}
      aria-pressed={selected}
      bg={selected ? "var(--mantine-primary-color-light)" : undefined}
      style={{ borderRadius: "var(--mantine-radius-sm)" }}
    >
      <Group gap="xs" wrap="nowrap" align="flex-start">
        <Icon
          size={20}
          weight="fill"
          color={color}
          style={{ flexShrink: 0 }}
          aria-hidden
        />
        <div style={{ minWidth: 0 }}>
          <Text size="sm" fw={600}>
            {w.severityLabel}: {w.event}
          </Text>
          <Text size="xs">{areaText(w.cities)}</Text>
          <Text size="xs" c="dimmed">
            {timesText(w, nowMs)} · {SOURCE_NAMES[w.source]}
          </Text>
        </div>
      </Group>
    </UnstyledButton>
  );
}

/** Official warnings; choosing one shows its area, choosing it again hides it. */
export function WarningList({
  warnings,
  nowMs,
  selected,
  onSelect,
}: {
  warnings: NonNullable<NowResponse["warnings"]>;
  nowMs: number;
  selected: string | undefined;
  onSelect: (id: string | undefined) => void;
}) {
  const items = sortWarnings(warnings.items, nowMs);
  const active = items.filter((w) => warningPhase(w, nowMs) === "active");
  const upcoming = items.filter((w) => warningPhase(w, nowMs) !== "active");
  const problems = sourceProblems(warnings, nowMs);
  const rows = (list: Warning[], label: string) => (
    <Stack component="ul" gap={0} m={0} p={0} aria-label={label}>
      {list.map((w) => (
        <li key={w.id} style={{ listStyle: "none" }}>
          <WarningRow
            warning={w}
            nowMs={nowMs}
            selected={w.id === selected}
            onSelect={onSelect}
          />
        </li>
      ))}
    </Stack>
  );
  return (
    <Stack gap={4}>
      <Title order={2} size="h6">
        Avisos oficiais
      </Title>
      {active.length > 0 && rows(active, "Avisos em vigor")}
      {upcoming.length > 0 && (
        <>
          {active.length === 0 && problems.length === 0 && (
            <Text size="sm" c="dimmed">
              Nenhum aviso de chuva ou deslizamento em vigor.
            </Text>
          )}
          <details open={upcoming.some((w) => w.id === selected) || undefined}>
            <Text component="summary" size="sm" py={6}>
              Próximos avisos ({upcoming.length})
            </Text>
            {rows(upcoming, "Próximos avisos")}
          </details>
        </>
      )}
      {problems.map((problem) => (
        <Group key={problem} gap={6} wrap="nowrap" align="flex-start">
          <WarningCircleIcon
            size={16}
            weight="bold"
            style={{ flexShrink: 0 }}
            aria-hidden
          />
          <Text size="xs" fw={600}>
            {problem}
          </Text>
        </Group>
      ))}
      {items.length === 0 && problems.length === 0 && (
        <Text size="sm" c="dimmed">
          Nenhum aviso de chuva ou deslizamento do INMET ou do Cemaden para a
          região.
        </Text>
      )}
    </Stack>
  );
}
