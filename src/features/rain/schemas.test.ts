import { describe, expect, it } from "bun:test";
import { z } from "zod";
import {
  type Flood,
  type NowResponse,
  NowResponseSchema,
  type RainSearch,
  RainSearchSchema,
} from "./schemas";

const AT = "2026-12-23T20:50:00.000Z";
const OLD: NowResponse = {
  generatedAt: AT,
  snapshotAt: AT,
  stations: [],
  sources: [{ id: "rain", lastSuccessAt: AT, failing: false }],
};
const NEW: NowResponse = {
  ...OLD,
  levels: {
    status: { lastSuccessAt: AT, failing: false },
    stations: [
      {
        id: "26",
        name: "Caieiras (F-36 - Rio Juqueri)",
        owner: "SABESP",
        city: "Caieiras",
        lat: -23.36,
        lon: -46.75,
        gap: 10,
        lastAt: AT,
        trend: "falling",
        changeCm: null,
      },
    ],
  },
  warnings: {
    inmet: { lastSuccessAt: AT, failing: false },
    cemaden: { lastSuccessAt: null, failing: true },
    items: [
      {
        id: "inmet:28963",
        source: "inmet",
        event: "Tempestade",
        severity: 1,
        severityLabel: "Perigo Potencial",
        cities: ["3550308"],
        startsAt: AT,
        endsAt: null,
        firstSeenAt: AT,
        risks: ["Chuva entre 20 e 30 mm/h."],
      },
    ],
  },
};

const flood: Flood = {
  id: "2026-12-23|AV NSRA DO O|null|null|10:21",
  day: "2026-12-23",
  zone: "Zona Norte",
  district: "Casa Verde",
  street: "AV NSRA DO O",
  direction: null,
  reference: null,
  startsAt: AT,
  endsAt: null,
  open: true,
  passable: true,
  place: { precision: "none" },
};
const WITH_FLOODS: NowResponse = {
  ...NEW,
  floods: {
    status: { lastSuccessAt: AT, failing: false },
    items: [
      flood,
      { ...flood, place: { precision: "intersection", at: [-46.68, -23.5] } },
      {
        ...flood,
        direction: "AMBOS",
        reference: "400",
        endsAt: AT,
        place: {
          precision: "street",
          lines: [
            [
              [-46.68, -23.5],
              [-46.69, -23.51],
            ],
          ],
        },
      },
    ],
  },
};

/** What tabs opened before levels and warnings use. Don't update it. */
const FirstReleaseSchema = z.object({
  generatedAt: z.iso.datetime(),
  snapshotAt: z.iso.datetime().nullable(),
  stations: z.array(z.unknown()),
  sources: z.array(
    z.object({
      id: z.literal("rain"),
      lastSuccessAt: z.iso.datetime().nullable(),
      failing: z.boolean(),
    }),
  ),
});

/** What tabs opened before floods use, copied whole. Don't update it. */
const SecondReleaseSchema = (() => {
  const StationSchema = z.object({
    id: z.string(),
    name: z.string(),
    owner: z.string(),
    city: z.string(),
    lat: z.number(),
    lon: z.number(),
    gap: z.number(),
    lastAt: z.iso.datetime(),
    h1: z.number().nullable(),
    h6: z.number().nullable(),
    h24: z.number().nullable(),
  });
  const LevelStationSchema = z.object({
    id: z.string(),
    name: z.string(),
    owner: z.string(),
    city: z.string(),
    lat: z.number(),
    lon: z.number(),
    gap: z.number(),
    lastAt: z.iso.datetime(),
    trend: z.enum(["rising", "steady", "falling"]).nullable(),
    changeCm: z.number().nullable(),
  });
  const WarningSchema = z.object({
    id: z.string(),
    source: z.enum(["inmet", "cemaden"]),
    event: z.string(),
    severity: z.union([z.literal(1), z.literal(2), z.literal(3)]),
    severityLabel: z.string(),
    cities: z.array(z.string()),
    startsAt: z.iso.datetime().nullable(),
    endsAt: z.iso.datetime().nullable(),
    firstSeenAt: z.iso.datetime(),
    risks: z.array(z.string()),
  });
  const SourceStatusSchema = z.object({
    lastSuccessAt: z.iso.datetime().nullable(),
    failing: z.boolean(),
  });
  return z.object({
    generatedAt: z.iso.datetime(),
    snapshotAt: z.iso.datetime().nullable(),
    stations: z.array(StationSchema),
    sources: z.array(
      z.object({
        id: z.literal("rain"),
        lastSuccessAt: z.iso.datetime().nullable(),
        failing: z.boolean(),
      }),
    ),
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
})();

describe("NowResponseSchema", () => {
  it("reads a response cached before levels and warnings", () => {
    expect(NowResponseSchema.parse(OLD)).toEqual(OLD);
  });

  it("keeps levels and warnings", () => {
    expect(NowResponseSchema.parse(NEW)).toEqual(NEW);
  });

  it("reads a response cached before floods, and keeps floods", () => {
    expect(NowResponseSchema.parse(NEW).floods).toBeUndefined();
    expect(NowResponseSchema.parse(WITH_FLOODS)).toEqual(WITH_FLOODS);
  });

  it("is still readable by tabs opened before floods", () => {
    expect(SecondReleaseSchema.parse(WITH_FLOODS)).toEqual(NEW);
  });

  it("is still readable by tabs opened before them", () => {
    expect(FirstReleaseSchema.safeParse(NEW).success).toBe(true);
  });
});

describe("RainSearchSchema", () => {
  it("reads the levels layer and the chosen warning", () => {
    expect(
      RainSearchSchema.parse({ levels: true, warning: "inmet:1" }),
    ).toEqual({ levels: true, warning: "inmet:1" });
  });

  it("reads the chosen flood and the hidden flood layer", () => {
    const search = { flood: "2026-12-16|R A|AMBOS|null|17:00", floods: false };
    expect(RainSearchSchema.parse(search)).toEqual(search as RainSearch);
  });

  it("shows floods unless the link hides them", () => {
    for (const floods of [undefined, true, "false", 0])
      expect(RainSearchSchema.parse({ floods }).floods).toBeUndefined();
    expect(RainSearchSchema.parse({ flood: 7 }).flood).toBeUndefined();
  });

  it("shows the estimated flood areas only when the link asks", () => {
    expect(RainSearchSchema.parse({ areas: true }).areas).toBe(true);
    for (const areas of [undefined, false, "true", 1])
      expect(RainSearchSchema.parse({ areas }).areas).toBeUndefined();
  });

  it("reads the region, falling back to the default", () => {
    const region = (value: unknown) =>
      RainSearchSchema.parse({ region: value }).region;
    expect(region("campinas")).toBe("campinas");
    expect(region("state")).toBe("state");
    for (const bad of ["xyz", 1, undefined])
      expect(region(bad)).toBeUndefined();
  });

  it("ignores invalid values", () => {
    const search = RainSearchSchema.parse({ levels: "banana", warning: 7 });
    expect(search.levels).toBeUndefined();
    expect(search.warning).toBeUndefined();
  });
});
