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

export const LevelStationSchema = z.object({
  id: z.string(),
  name: z.string(),
  owner: z.string(),
  city: z.string(),
  lat: z.number(),
  lon: z.number(),
  /** Minutes between readings. */
  gap: z.number(),
  lastAt: z.iso.datetime(),
  /** The last hour against the two before; null means it can't be told. */
  trend: z.enum(["rising", "steady", "falling"]).nullable(),
  /** The same change in cm; null when the station's unit isn't certain. */
  changeCm: z.number().nullable(),
});
export type LevelStation = z.infer<typeof LevelStationSchema>;
export type Trend = NonNullable<LevelStation["trend"]>;

export const WarningSchema = z.object({
  id: z.string(),
  source: z.enum(["inmet", "cemaden"]),
  event: z.string(),
  /** 1 to 3, mildest first; `severityLabel` is the source's own word. */
  severity: z.union([z.literal(1), z.literal(2), z.literal(3)]),
  severityLabel: z.string(),
  /** IBGE codes, metro area only. */
  cities: z.array(z.string()),
  startsAt: z.iso.datetime().nullable(),
  endsAt: z.iso.datetime().nullable(),
  /** When ChuvaSP first saw it. */
  firstSeenAt: z.iso.datetime(),
  risks: z.array(z.string()),
});
export type Warning = z.infer<typeof WarningSchema>;

export const SourceStatusSchema = z.object({
  lastSuccessAt: z.iso.datetime().nullable(),
  failing: z.boolean(),
});
export type SourceStatus = z.infer<typeof SourceStatusSchema>;

/** GET /api/stations/:id: 24 hourly points, oldest first. */
export const HistoryResponseSchema = z.object({
  id: z.string(),
  kind: z.enum(["rain", "level"]),
  /**
   * Rain in mm, or the level's change since the first point. Null means no
   * data.
   */
  points: z.array(
    z.object({ at: z.iso.datetime(), value: z.number().nullable() }),
  ),
});
export type HistoryResponse = z.infer<typeof HistoryResponseSchema>;

/** GET /api/now. */
export const NowResponseSchema = z.object({
  generatedAt: z.iso.datetime(),
  /** Null before the first collection. */
  snapshotAt: z.iso.datetime().nullable(),
  stations: z.array(StationSchema),
  /** Rain only: tabs opened before the other sources reject any other id. */
  sources: z.array(
    z.object({
      id: z.literal("rain"),
      lastSuccessAt: z.iso.datetime().nullable(),
      failing: z.boolean(),
    }),
  ),
  // Optional: the CDN may still hold a response from before them.
  levels: z
    .object({
      status: SourceStatusSchema,
      stations: z.array(LevelStationSchema),
    })
    .optional(),
  warnings: z
    .object({
      inmet: SourceStatusSchema,
      cemaden: SourceStatusSchema,
      items: z.array(WarningSchema),
    })
    .optional(),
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
  levels: z.literal(true).optional().catch(undefined),
  warning: z.string().optional().catch(undefined),
});
export type RainSearch = z.infer<typeof RainSearchSchema>;
