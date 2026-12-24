import { Box, Group, Text, UnstyledButton } from "@mantine/core";
import type { Flood } from "~/features/rain/schemas";
import { floodIconOf } from "../icons";
import {
  APPROXIMATE,
  floodStatus,
  startText,
  UNPLACED,
  whereText,
} from "../text";
import { FloodMark, MARK_WIDTH } from "./FloodMark";

/** A flood; choosing one shows it on the map, choosing it again lets go. */
export function FloodRow({
  flood: f,
  nowMs,
  selected,
  onSelect,
  distance,
  rain,
}: {
  flood: Flood;
  nowMs: number;
  selected: boolean;
  onSelect: (id: string | undefined) => void;
  distance?: string;
  /** The rain measured near it, on a day's page. */
  rain?: string;
}) {
  const { precision } = f.place;
  const where = whereText(f);
  const text = (
    <Group gap="xs" wrap="nowrap" align="flex-start">
      <Box
        mt={2}
        w={MARK_WIDTH}
        h={16}
        style={{ flexShrink: 0, textAlign: "center" }}
      >
        {precision !== "none" && (
          <FloodMark
            icon={floodIconOf(f, nowMs)}
            street={precision === "street"}
          />
        )}
      </Box>
      <div style={{ minWidth: 0 }}>
        <Text size="sm" fw={600}>
          {f.street}
        </Text>
        {distance && <Text size="xs">{distance}</Text>}
        <Text size="xs">
          <Text span inherit fw={600}>
            {floodStatus(f, nowMs)}
          </Text>{" "}
          · {startText(f, nowMs)}
        </Text>
        {where && <Text size="xs">{where}</Text>}
        {rain && <Text size="xs">{rain}</Text>}
        <Text size="xs" c="dimmed">
          {f.district} · {f.zone}
        </Text>
        {precision !== "intersection" && (
          <Text size="xs" c="dimmed">
            {precision === "street" ? APPROXIMATE : UNPLACED}
          </Text>
        )}
      </div>
    </Group>
  );
  const box = { w: "100%", py: 5, px: 6, mx: -6 } as const;
  // Nothing to show on the map, so nothing to choose.
  if (precision === "none") return <Box {...box}>{text}</Box>;
  return (
    <UnstyledButton
      {...box}
      onClick={() => onSelect(selected ? undefined : f.id)}
      aria-pressed={selected}
      bg={selected ? "var(--mantine-primary-color-light)" : undefined}
      style={{ borderRadius: "var(--mantine-radius-sm)" }}
    >
      {text}
    </UnstyledButton>
  );
}
