import { describe, expect, it } from "bun:test";
import { z } from "zod";
import {
  type NowResponse,
  NowResponseSchema,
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

describe("NowResponseSchema", () => {
  it("reads a response cached before levels and warnings", () => {
    expect(NowResponseSchema.parse(OLD)).toEqual(OLD);
  });

  it("keeps levels and warnings", () => {
    expect(NowResponseSchema.parse(NEW)).toEqual(NEW);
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

  it("ignores invalid values", () => {
    const search = RainSearchSchema.parse({ levels: "banana", warning: 7 });
    expect(search.levels).toBeUndefined();
    expect(search.warning).toBeUndefined();
  });
});
