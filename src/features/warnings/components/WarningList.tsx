import { Group, Stack, Text, Title, UnstyledButton } from "@mantine/core";
import {
  WarningCircleIcon,
  WarningIcon,
  WarningOctagonIcon,
} from "@phosphor-icons/react";
import type { Scope } from "~/features/area/regions";
import { warningsIn } from "~/features/area/scope";
import type { NowResponse, Warning } from "~/features/rain/schemas";
import { sortWarnings, warningPhase } from "../active";
import {
  areaText,
  elsewhereText,
  noneText,
  SOURCE_NAMES,
  sourceProblems,
  timesText,
} from "../text";

/** Shape and colour both change; the severity is also always in words. */
const SEVERITY = {
  1: { Icon: WarningCircleIcon, color: "var(--warning-1, #a16207)" },
  2: { Icon: WarningIcon, color: "var(--warning-2, #d9480f)" },
  3: { Icon: WarningOctagonIcon, color: "var(--warning-3, #e03131)" },
} as const;

/** One warning, in words. */
export function WarningContent({
  warning: w,
  scope,
  nowMs,
  hideArea = false,
}: {
  warning: Warning;
  scope: Scope;
  nowMs: number;
  /** Where the page already says which city it is about. */
  hideArea?: boolean;
}) {
  const { Icon, color } = SEVERITY[w.severity];
  return (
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
        {!hideArea && <Text size="xs">{areaText(w.cities, scope)}</Text>}
        <Text size="xs" c="dimmed">
          {timesText(w, nowMs)} · {SOURCE_NAMES[w.source]}
        </Text>
      </div>
    </Group>
  );
}

function WarningRow({
  warning: w,
  scope,
  nowMs,
  selected,
  onSelect,
}: {
  warning: Warning;
  scope: Scope;
  nowMs: number;
  selected: boolean;
  onSelect: (id: string | undefined) => void;
}) {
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
      <WarningContent warning={w} scope={scope} nowMs={nowMs} />
    </UnstyledButton>
  );
}

/**
 * The scope's official warnings, and how many there are elsewhere; choosing
 * one shows its area, choosing it again hides it.
 */
export function WarningList({
  warnings,
  nowMs,
  selected,
  onSelect,
  scope,
  onScope,
  visitorCities,
}: {
  warnings: NonNullable<NowResponse["warnings"]>;
  nowMs: number;
  selected: string | undefined;
  onSelect: (id: string | undefined) => void;
  scope: Scope;
  onScope: (scope: Scope) => void;
  /** Empty unless "Perto de mim" is open. */
  visitorCities: string[];
}) {
  const { here, elsewhere } = warningsIn(warnings.items, scope, visitorCities);
  // A chosen one is on the map, so it stays in the list wherever it is.
  const chosen = elsewhere.filter((w) => w.id === selected);
  const others = elsewhereText(
    elsewhere.filter((w) => w.id !== selected),
    nowMs,
  );
  const items = sortWarnings([...here, ...chosen], nowMs);
  const active = items.filter((w) => warningPhase(w, nowMs) === "active");
  const upcoming = items.filter((w) => warningPhase(w, nowMs) !== "active");
  const noneHere = !here.some((w) => warningPhase(w, nowMs) === "active");
  const problems = sourceProblems(warnings, nowMs, scope);
  const rows = (list: Warning[], label: string) => (
    <Stack component="ul" gap={0} m={0} p={0} aria-label={label}>
      {list.map((w) => (
        <li key={w.id} style={{ listStyle: "none" }}>
          <WarningRow
            warning={w}
            scope={scope}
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
      {noneHere && problems.length === 0 && (
        <Text size="sm" c="dimmed">
          {noneText(scope)}
        </Text>
      )}
      {active.length > 0 && rows(active, "Avisos em vigor")}
      {upcoming.length > 0 && (
        <details open={upcoming.some((w) => w.id === selected) || undefined}>
          <Text component="summary" size="sm" py={6}>
            Próximos avisos ({upcoming.length})
          </Text>
          {rows(upcoming, "Próximos avisos")}
        </details>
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
      {others && (
        <UnstyledButton py={6} onClick={() => onScope("state")}>
          <Text size="sm" fw={600}>
            {others}{" "}
            <Text span inherit td="underline">
              Ver todo o estado
            </Text>
          </Text>
        </UnstyledButton>
      )}
    </Stack>
  );
}
