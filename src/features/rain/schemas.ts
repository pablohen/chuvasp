import { z } from "zod";
import { SCOPES } from "../area/regions";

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
  /** IBGE codes, the state's only. */
  cities: z.array(z.string()),
  startsAt: z.iso.datetime().nullable(),
  endsAt: z.iso.datetime().nullable(),
  /** When ChuvaSP first saw it. */
  firstSeenAt: z.iso.datetime(),
  risks: z.array(z.string()),
});
export type Warning = z.infer<typeof WarningSchema>;

const PointSchema = z.tuple([z.number(), z.number()]);

/** A flooded street, as CGE wrote it. */
export const FloodSchema = z.object({
  id: z.string(),
  /** "2026-12-16", in Brasília. */
  day: z.iso.date(),
  zone: z.string(),
  district: z.string(),
  street: z.string(),
  direction: z.string().nullable(),
  reference: z.string().nullable(),
  startsAt: z.iso.datetime(),
  endsAt: z.iso.datetime().nullable(),
  /** CGE's "ativo", which it may never clear: see `floodPhase`. */
  open: z.boolean(),
  passable: z.boolean(),
  /** Longitude first. "street" is somewhere along those lines. */
  place: z.discriminatedUnion("precision", [
    z.object({ precision: z.literal("intersection"), at: PointSchema }),
    z.object({
      precision: z.literal("street"),
      lines: z.array(z.array(PointSchema)),
    }),
    z.object({ precision: z.literal("none") }),
  ]),
});
export type Flood = z.infer<typeof FloodSchema>;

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
      /**
       * Whether both last reads covered the state. Without it, only Greater
       * São Paulo is known: the server or its data is from before that.
       */
      statewide: z.boolean().optional(),
      items: z.array(WarningSchema),
    })
    .optional(),
  /** Today's, and yesterday's still open. */
  floods: z
    .object({ status: SourceStatusSchema, items: z.array(FloodSchema) })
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
  flood: z.string().optional().catch(undefined),
  /** Floods are shown unless this hides them. */
  floods: z.literal(false).optional().catch(undefined),
  /** Greater São Paulo unless this says otherwise. */
  region: z.enum(SCOPES).optional().catch(undefined),
  /** The estimated flood areas. */
  areas: z.literal(true).optional().catch(undefined),
});
export type RainSearch = z.infer<typeof RainSearchSchema>;
