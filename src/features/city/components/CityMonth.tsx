import { Stack, Text } from "@mantine/core";
import {
  monthLine,
  monthText,
  USUAL_NOTE,
  verdictOf,
} from "~/features/month/text";
import type { RainMonth } from "../schemas";
import { noStationText } from "../text";
import { LongList } from "./LongList";

/** `place` only for other cities' stations. */
type Row = { id: string; name: string; place?: string };

/** Each station's rain this month and in the last one, beside the usual. */
export function CityMonth({
  withoutStation,
  rows,
  months,
  nowMs,
  labelledBy,
}: {
  /** The city's name, when the stations are other cities'. */
  withoutStation: string | undefined;
  rows: Row[];
  months: RainMonth[];
  nowMs: number;
  labelledBy: string;
}) {
  const all = months.map((month) => {
    const totals = new Map(month.stations.map((s) => [s.id, s]));
    const line = monthLine(
      rows.map(({ id }) => totals.get(id)),
      month,
      nowMs,
    );
    return { month, totals, line };
  });
  const lines = all.flatMap(({ line }) => line ?? []);
  const listed = rows.flatMap((row) => {
    const texts = all.flatMap(({ month, totals, line }) => {
      const total = totals.get(row.id);
      // The line speaks for the others.
      if (line && !(total && verdictOf(total, month) === "passed")) return [];
      return monthText(total, month, nowMs);
    });
    const silent = !all.some(({ totals }) => totals.has(row.id));
    return texts.length > 0 ? [{ ...row, texts, silent }] : [];
  });
  return (
    <>
      {lines.map((line) => (
        <Text key={line} size="sm">
          {line}
        </Text>
      ))}
      {withoutStation && (
        <Text size="sm">
          {noStationText(withoutStation, listed.length === rows.length)}
        </Text>
      )}
      {listed.length > 0 && (
        <>
          <LongList items={listed} isSilent={(row) => row.silent}>
            {(part, label) => (
              <Stack
                component="ul"
                gap="xs"
                m={0}
                p={0}
                maw={720}
                aria-label={label}
                aria-labelledby={label ? undefined : labelledBy}
              >
                {part.map(({ id, name, place, texts }) => (
                  <li key={id} style={{ listStyle: "none" }}>
                    <Text size="sm" fw={600}>
                      {name}
                    </Text>
                    {place && <Text size="xs">{place}</Text>}
                    {texts.map((text) => (
                      <Text key={text} size="sm">
                        {text}
                      </Text>
                    ))}
                  </li>
                ))}
              </Stack>
            )}
          </LongList>
          <Text size="xs" c="dimmed" maw={720}>
            {USUAL_NOTE}
          </Text>
        </>
      )}
    </>
  );
}
