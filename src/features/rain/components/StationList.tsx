import { Group, Stack, Text, UnstyledButton } from "@mantine/core";
import type { Station } from "../schemas";
import { shortName } from "../view";

/** Stations as rows; choosing one opens it on the map. */
export function StationList({
  label,
  rows,
  selected,
  onSelect,
}: {
  label: string;
  rows: { station: Station; value: string; detail?: string }[];
  selected: string | undefined;
  onSelect: (id: string) => void;
}) {
  return (
    <Stack component="ol" gap={0} m={0} p={0} aria-label={label}>
      {rows.map(({ station, value, detail }) => (
        <li key={station.id} style={{ listStyle: "none" }}>
          <UnstyledButton
            w="100%"
            py={5}
            px={6}
            mx={-6}
            onClick={() => onSelect(station.id)}
            aria-current={station.id === selected ? "true" : undefined}
            bg={
              station.id === selected
                ? "var(--mantine-primary-color-light)"
                : undefined
            }
            style={{ borderRadius: "var(--mantine-radius-sm)" }}
          >
            <Group justify="space-between" wrap="nowrap" gap="sm">
              <div style={{ minWidth: 0 }}>
                <Text size="sm" truncate>
                  {shortName(station.name, station.city)}
                </Text>
                <Text size="xs" c="dimmed" truncate>
                  {[station.city, detail].filter(Boolean).join(" · ")}
                </Text>
              </div>
              <Text
                size="sm"
                fw={600}
                style={{
                  whiteSpace: "nowrap",
                  fontVariantNumeric: "tabular-nums",
                }}
              >
                {value}
              </Text>
            </Group>
          </UnstyledButton>
        </li>
      ))}
    </Stack>
  );
}
