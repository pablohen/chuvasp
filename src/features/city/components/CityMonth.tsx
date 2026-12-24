import { Stack, Text } from "@mantine/core";
import { monthText, USUAL_NOTE } from "~/features/month/text";
import type { RainMonth } from "../schemas";

/** Each station's rain this month and in the last one, beside the usual. */
export function CityMonth({
  rows,
  months,
  nowMs,
  labelledBy,
}: {
  /** `place` only for other cities' stations. */
  rows: { id: string; name: string; place?: string }[];
  months: RainMonth[];
  nowMs: number;
  labelledBy: string;
}) {
  return (
    <>
      <Stack
        component="ul"
        gap="xs"
        m={0}
        p={0}
        maw={720}
        aria-labelledby={labelledBy}
      >
        {rows.map(({ id, name, place }) => (
          <li key={id} style={{ listStyle: "none" }}>
            <Text size="sm" fw={600}>
              {name}
            </Text>
            {place && <Text size="xs">{place}</Text>}
            {months.map((month) => (
              <Text key={month.month} size="sm">
                {monthText(
                  month.stations.find((s) => s.id === id),
                  month,
                  nowMs,
                )}
              </Text>
            ))}
          </li>
        ))}
      </Stack>
      <Text size="xs" c="dimmed" maw={720}>
        {USUAL_NOTE}
      </Text>
    </>
  );
}
