import { z } from "zod";
import { NowResponseSchema, StationSchema } from "../rain/schemas";

const RainMonthSchema = z.object({
  /** "2027-01". */
  month: z.string(),
  /** The newest day with stored rain: "2027-01-14". */
  until: z.string(),
  /** Days of the month that are over. */
  elapsed: z.number(),
  length: z.number(),
  /** Only those with data. */
  stations: z.array(
    z.object({
      id: z.string(),
      mm: z.number(),
      /** How many days have data. */
      days: z.number(),
      /** The estimate for the whole month, in mm. */
      usual: z.number().nullable(),
      /** The usual changes a lot nearby, so nothing is judged against it. */
      rough: z.boolean(),
      /** The neighbours measured far more. */
      suspect: z.boolean(),
    }),
  ),
});
export type RainMonth = z.infer<typeof RainMonthSchema>;

/** GET /api/cities/:slug: the part of /api/now about one city. */
export const CityResponseSchema = NowResponseSchema.pick({
  generatedAt: true,
  snapshotAt: true,
  sources: true,
  levels: true,
  warnings: true,
}).extend({
  stations: z.array(StationSchema),
  /** Only for a city without a station: the three nearest, from its middle. */
  nearest: z.array(z.object({ station: StationSchema, km: z.number() })),
  /** This month, then the last one, at the stations above. */
  months: z.array(RainMonthSchema).optional(),
});
export type CityResponse = z.infer<typeof CityResponseSchema>;
