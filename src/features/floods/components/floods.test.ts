import { describe, expect, it } from "bun:test";
import type { Flood } from "~/features/rain/schemas";
import { parseFloods } from "../parse";
import { noFloodsText } from "../text";
import { floodBounds, groupFloods, toFloodFeatures } from "./floods";

const NOW = Date.parse("2026-12-16T21:00:00Z");
const at = (hoursAgo: number) =>
  new Date(NOW - hoursAgo * 3600_000).toISOString();
const flood = (id: string, rest: Partial<Flood> = {}): Flood => ({
  id,
  day: "2026-12-16",
  zone: "Zona Norte",
  district: "Casa Verde",
  street: "R SAMARITA",
  direction: null,
  reference: null,
  startsAt: at(2),
  endsAt: null,
  open: true,
  passable: false,
  place: { precision: "intersection", at: [-46.6, -23.5] },
  ...rest,
});
const street: Flood["place"] = {
  precision: "street",
  lines: [
    [
      [-46.7, -23.5],
      [-46.6, -23.6],
    ],
    [
      [-46.65, -23.4],
      [-46.62, -23.45],
    ],
  ],
};
const ids = (floods: Flood[]) => floods.map((f) => f.id);

describe("groupFloods", () => {
  it("puts impassable floods first, then the latest", () => {
    const groups = groupFloods(
      [
        flood("ended", { open: false, endsAt: at(1) }),
        flood("passable", { passable: true, startsAt: at(0.5) }),
        flood("old", { startsAt: at(3) }),
        flood("unknown", { open: false }),
        flood("new", { startsAt: at(1) }),
        flood("just ended", { open: false, endsAt: at(0.1) }),
      ],
      NOW,
    );
    expect(ids(groups.active)).toEqual(["new", "old", "passable"]);
    expect(ids(groups.unknown)).toEqual(["unknown"]);
    expect(ids(groups.ended)).toEqual(["just ended", "ended"]);
  });

  it("keeps a heavy day's open floods until the next day ends", async () => {
    const page = await Bun.file(
      new URL("../fixtures/2026-12-16.html", import.meta.url),
    ).text();
    const items = parseFloods(page, "2026-12-16").map((f) =>
      flood(f.id, {
        open: f.open,
        startsAt: f.startsAt.toISOString(),
        endsAt: f.endsAt?.toISOString() ?? null,
      }),
    );
    for (const [time, active, unknown] of [
      ["2026-12-17T03:30:00Z", 17, 0], // 00:30
      ["2026-12-17T15:15:00Z", 0, 17], // 12:15
      ["2026-12-18T02:50:00Z", 0, 17], // 23:50
      ["2026-12-18T03:05:00Z", 0, 0], // 00:05 the day after
    ] as const) {
      const now = Date.parse(time);
      const groups = groupFloods(items, now);
      expect(groups.active).toHaveLength(active);
      expect(groups.unknown).toHaveLength(unknown);
      expect(groups.ended).toEqual([]);
      const status = {
        lastSuccessAt: time.replace("Z", ".000Z"),
        failing: false,
      };
      const text = noFloodsText(
        status,
        [...groups.active, ...groups.unknown],
        now,
      );
      if (active) expect(text).toBeNull();
      else if (unknown)
        expect(text).toStartWith("17 alagamentos de ontem sem horário de fim");
      else expect(text).toBe("Nenhum alagamento registrado pelo CGE hoje.");
    }
  });

  it("keeps only yesterday's open floods, as the server does", () => {
    // An old response, still open after midnight in Brasília.
    const midnight = Date.parse("2026-12-17T03:10:00Z");
    const groups = groupFloods(
      [
        flood("active"),
        flood("ended", { open: false, endsAt: at(1) }),
        flood("unknown", { open: false }),
      ],
      midnight,
    );
    expect(ids(groups.active)).toEqual(["active"]);
    expect(groups.unknown).toEqual([]);
    expect(groups.ended).toEqual([]);
  });
});

describe("toFloodFeatures", () => {
  it("draws a point or lines, and leaves out what has no place", () => {
    const { features } = toFloodFeatures(
      [
        flood("point"),
        flood("street", { place: street, passable: true }),
        flood("none", { place: { precision: "none" } }),
        flood("ended", { open: false, endsAt: at(1) }),
        flood("unknown", { open: false }),
      ],
      "street",
      NOW,
    );
    expect(features.map((f) => [f.geometry.type, f.properties])).toEqual([
      ["Point", { id: "point", icon: "impassable", order: 6, chosen: false }],
      [
        "MultiLineString",
        { id: "street", icon: "passable", order: 5, chosen: true },
      ],
      ["Point", { id: "ended", icon: "ended", order: 0, chosen: false }],
      ["Point", { id: "unknown", icon: "unknown", order: 2, chosen: false }],
    ]);
  });
});

it("keeps a chosen ended flood below an active one", () => {
  const { features } = toFloodFeatures(
    [
      flood("ended", { open: false, endsAt: at(1) }),
      flood("other", { open: false, endsAt: at(1) }),
      flood("active", { passable: true }),
    ],
    "ended",
    NOW,
  );
  const [ended, other, active] = features.map((f) => f.properties.order);
  expect(ended).toBeGreaterThan(other as number);
  expect(ended).toBeLessThan(active as number);
});

describe("floodBounds", () => {
  it("covers every line of a street, and nothing without a place", () => {
    expect(floodBounds(flood("street", { place: street }))).toEqual([
      -46.7, -23.6, -46.6, -23.4,
    ]);
    expect(floodBounds(flood("point"))).toEqual([-46.6, -23.5, -46.6, -23.5]);
    expect(
      floodBounds(flood("none", { place: { precision: "none" } })),
    ).toBeNull();
  });
});
