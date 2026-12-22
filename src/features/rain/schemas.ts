import { z } from "zod";

const mm = z.number().nullable();

export const StationSchema = z.object({
  id: z.string(),
  name: z.string(),
  owner: z.string(),
  city: z.string(),
  lat: z.number(),
  lon: z.number(),
  /** Minutes between readings. */
  gap: z.number(),
  lastAt: z.iso.datetime(),
  /** Millimetres over the window; null means no data, never "no rain". */
  h1: mm,
  h6: mm,
  h24: mm,
});
export type Station = z.infer<typeof StationSchema>;

/** GET /api/now. */
export const NowResponseSchema = z.object({
  generatedAt: z.iso.datetime(),
  /** Null before the first collection. */
  snapshotAt: z.iso.datetime().nullable(),
  stations: z.array(StationSchema),
  sources: z.array(
    z.object({
      id: z.literal("rain"),
      lastSuccessAt: z.iso.datetime().nullable(),
      failing: z.boolean(),
    }),
  ),
});
export type NowResponse = z.infer<typeof NowResponseSchema>;

/**
 * The map's URL state. Anything invalid falls back to the default view, and
 * the default window (1 h) stays out of the URL.
 */
export const RainSearchSchema = z.object({
  h: z
    .union([z.literal(6), z.literal(24)])
    .optional()
    .catch(undefined),
  // The router parses ?station=920 as a number.
  station: z
    .union([z.string(), z.number()])
    .transform(String)
    .optional()
    .catch(undefined),
});
export type RainSearch = z.infer<typeof RainSearchSchema>;
