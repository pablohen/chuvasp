import { z } from "zod";
import { NowResponseSchema, StationSchema } from "../rain/schemas";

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
});
export type CityResponse = z.infer<typeof CityResponseSchema>;
