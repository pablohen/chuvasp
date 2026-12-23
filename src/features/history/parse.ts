import { z } from "zod";
import type { HistoryResponse } from "~/features/rain/schemas";

const HOURS = 24;
const HOUR_MS = 3600_000;
/** An hourly total above this is a broken gauge, not rain. */
const MAX_MM = 200;

const firstHour = (now: Date) =>
  (Math.floor(now.getTime() / HOUR_MS) - (HOURS - 1)) * HOUR_MS;

/** One station's hourly values, from 23 hours before the current one. */
export function historyUrl(id: string, now: Date): string {
  const query = new URLSearchParams({
    "station_prefix_ids[]": id,
    start_date: new Date(firstHour(now)).toISOString(),
    end_date: now.toISOString(),
    group_type: "hour",
  });
  return `https://cth.daee.sp.gov.br/sibh/api/v2/measurements?${query}`;
}

const ResponseSchema = z.object({ measurements: z.array(z.unknown()) });
const RowSchema = z.object({
  /** The hour's start in UTC: "2026/12/23 20". */
  date: z.string().regex(/^\d{4}\/\d{2}\/\d{2} \d{2}$/),
  value: z.number(),
});

const round = (n: number) => Math.round(n * 10) / 10;

/**
 * Exactly 24 hours, oldest first, ending with the current one. An hour SIBH
 * left out is null. Rain is in mm; levels are the change since the first
 * known hour. Throws when the response isn't what we expect.
 */
export function parseHistory(
  raw: unknown,
  kind: HistoryResponse["kind"],
  now: Date,
  /** What turns the station's level into centimetres. */
  scale = 1,
): HistoryResponse["points"] {
  const { measurements } = ResponseSchema.parse(raw);
  const values = new Map<number, number>();
  for (const item of measurements) {
    const row = RowSchema.safeParse(item);
    if (!row.success) continue;
    const { date, value } = row.data;
    const at = Date.parse(
      `${date.replaceAll("/", "-").replace(" ", "T")}:00:00.000Z`,
    );
    if (!Number.isNaN(at)) values.set(at, value);
  }
  // A few bad rows are noise; most of them mean the format changed.
  if (values.size < measurements.length / 2)
    throw new Error(
      `SIBH history: only ${values.size} of ${measurements.length} hours readable`,
    );

  const start = firstHour(now);
  const hours = Array.from({ length: HOURS }, (_, i) => start + i * HOUR_MS);
  if (measurements.length > 0 && !hours.some((at) => values.has(at)))
    throw new Error("SIBH history: no hour in the period asked for");

  const first = hours.map((at) => values.get(at)).find((v) => v !== undefined);
  return hours.map((at) => {
    const value = values.get(at);
    const point = { at: new Date(at).toISOString(), value: null };
    if (value === undefined) return point;
    if (kind === "level")
      return { ...point, value: round((value - (first ?? value)) * scale) };
    return value < 0 || value > MAX_MM
      ? point
      : { ...point, value: round(value) };
  });
}
