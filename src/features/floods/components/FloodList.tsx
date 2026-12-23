import { Group, SimpleGrid, Stack, Switch, Text, Title } from "@mantine/core";
import { WarningCircleIcon } from "@phosphor-icons/react";
import { useEffect, useMemo, useRef } from "react";
import type { Flood, NowResponse } from "~/features/rain/schemas";
import type { FloodIcon } from "../icons";
import { COVERAGE, floodsProblem, noFloodsText, unplacedText } from "../text";
import { FloodMark } from "./FloodMark";
import { FloodRow } from "./FloodRow";
import { groupFloods } from "./floods";

const FOLD_OVER = 5;
const LEGEND: [FloodIcon, string][] = [
  ["impassable", "Intransitável"],
  ["passable", "Transitável"],
  ["unknown", "Sem horário de fim"],
  ["ended", "Encerrado"],
];

/** Today's floods. Choosing one shows it on the map. */
export function FloodList({
  floods: { status, items },
  nowMs,
  shown,
  onShown,
  selected,
  onSelect,
  reveal,
}: {
  floods: NonNullable<NowResponse["floods"]>;
  nowMs: number;
  /** Whether the map shows them. */
  shown: boolean;
  onShown: (on: boolean) => void;
  selected: string | undefined;
  onSelect: (id: string | undefined) => void;
  /** A flood to scroll to; a new object on every request. */
  reveal: { id: string } | null;
}) {
  const { active, unknown, ended } = useMemo(
    () => groupFloods(items, nowMs),
    [items, nowMs],
  );
  const rowsRef = useRef(new Map<string, HTMLLIElement>());
  useEffect(() => {
    const row = reveal && rowsRef.current.get(reveal.id);
    if (!row) return;
    const fold = row.closest("details");
    if (fold) fold.open = true;
    row.scrollIntoView({ block: "nearest" });
  }, [reveal]);

  const all = [...active, ...unknown, ...ended];
  const unplaced = all.filter((f) => f.place.precision === "none").length;
  const problem = floodsProblem(status, nowMs);
  const none = noFloodsText(status, all, nowMs);
  const rows = (list: Flood[], label: string) =>
    list.length > 0 && (
      <Stack component="ul" gap={0} m={0} p={0} aria-label={label}>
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
              nowMs={nowMs}
              selected={f.id === selected}
              onSelect={onSelect}
            />
          </li>
        ))}
      </Stack>
    );
  return (
    <Stack gap={4}>
      <Title order={2} size="h6">
        Alagamentos
      </Title>
      {problem && (
        <Group gap={6} wrap="nowrap" align="flex-start">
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
      )}
      {none && (
        <Text size="sm" c="dimmed">
          {none}
        </Text>
      )}
      <Text size="xs" c="dimmed">
        {COVERAGE}
      </Text>
      {all.length > 0 && (
        <Stack gap={6} my={4}>
          <Switch
            size="sm"
            label="Alagamentos no mapa"
            checked={shown}
            onChange={(e) => onShown(e.currentTarget.checked)}
          />
          {shown && (
            <SimpleGrid cols={2} spacing="xs" verticalSpacing={4}>
              {LEGEND.map(([icon, label]) => (
                <Group key={icon} gap={6} wrap="nowrap">
                  <FloodMark icon={icon} />
                  <Text size="xs">{label}</Text>
                </Group>
              ))}
              <Group gap={6} wrap="nowrap">
                <FloodMark icon="impassable" street />
                <Text size="xs">Local aproximado</Text>
              </Group>
            </SimpleGrid>
          )}
          {unplaced > 0 && (
            <Text size="xs" fw={600}>
              {unplacedText(unplaced)}
            </Text>
          )}
        </Stack>
      )}
      {rows(active, "Alagamentos ativos")}
      {rows(unknown, "Alagamentos sem horário de fim")}
      {ended.length > FOLD_OVER ? (
        <details open={ended.some((f) => f.id === selected) || undefined}>
          <Text component="summary" size="sm" py={6}>
            Encerrados hoje ({ended.length})
          </Text>
          {rows(ended, "Alagamentos encerrados hoje")}
        </details>
      ) : (
        rows(ended, "Alagamentos encerrados hoje")
      )}
    </Stack>
  );
}
