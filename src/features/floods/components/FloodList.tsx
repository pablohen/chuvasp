import { Group, SimpleGrid, Stack, Switch, Text, Title } from "@mantine/core";
import { WarningCircleIcon } from "@phosphor-icons/react";
import { useEffect, useMemo, useRef } from "react";
import type { Flood, NowResponse } from "~/features/rain/schemas";
import { FLOOD_ICONS } from "../icons";
import {
  activeText,
  COVERAGE,
  endedText,
  floodsProblem,
  ICON_LABELS,
  LINE_MEANING,
  noEndText,
  noFloodsText,
  unplacedText,
} from "../text";
import { FloodMark } from "./FloodMark";
import { FloodRow } from "./FloodRow";
import { Fold } from "./Fold";
import { groupFloods } from "./floods";

const FOLD_OVER = 5;

/** The floods that `groupFloods` keeps. Choosing one shows it on the map. */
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
  const noEnd = noEndText(unknown, nowMs);
  const namesNoEnd = none?.includes(noEnd);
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
  /** What comes after the first few, folded. */
  const rest = (list: Flood[], countText: (folded: Flood[]) => string) => {
    const folded = list.slice(FOLD_OVER);
    if (folded.length === 0) return null;
    const summary = `Mais ${countText(folded)}`;
    return (
      <Fold summary={summary} holds={folded.find((f) => f.id === selected)?.id}>
        {rows(folded, summary)}
      </Fold>
    );
  };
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
        <Text size="sm" c={namesNoEnd ? undefined : "dimmed"}>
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
              {[...FLOOD_ICONS].reverse().map((icon) => (
                <Group key={icon} gap={6} wrap="nowrap">
                  <FloodMark icon={icon} />
                  <FloodMark icon={icon} street />
                  <Text size="xs">{ICON_LABELS[icon]}</Text>
                </Group>
              ))}
            </SimpleGrid>
          )}
          {shown && (
            <Text size="xs" c="dimmed">
              {LINE_MEANING}
            </Text>
          )}
          {unplaced > 0 && (
            <Text size="xs" fw={600}>
              {unplacedText(unplaced)}
            </Text>
          )}
        </Stack>
      )}
      {active.length > 0 && (
        <Text size="sm" fw={600}>
          {activeText(active.length)}
        </Text>
      )}
      {rows(active.slice(0, FOLD_OVER), "Alagamentos ativos")}
      {rest(active, (folded) => activeText(folded.length))}
      {unknown.length > 0 && !namesNoEnd && (
        <Text size="sm" fw={600}>
          {noEnd}
        </Text>
      )}
      {rows(unknown.slice(0, FOLD_OVER), "Alagamentos sem horário de fim")}
      {rest(unknown, (folded) => noEndText(folded, nowMs))}
      {rows(ended.slice(0, FOLD_OVER), "Alagamentos encerrados hoje")}
      {rest(ended, (folded) => endedText(folded.length))}
    </Stack>
  );
}
