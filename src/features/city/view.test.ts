import { describe, expect, it } from "bun:test";
import { type City, cityNamed, middleOf } from "~/features/area/cities";
import type {
  LevelStation,
  NowResponse,
  Station,
  Warning,
} from "~/features/rain/schemas";
import { CityResponseSchema } from "./schemas";
import { cityView } from "./view";

const AT = "2026-12-22T21:00:00.000Z";
const city = cityNamed("Osasco") as City;
const middle = middleOf(city);

/** A station `north` degrees from the middle of Osasco. */
const station = (id: string, name: string, north = 0): Station => ({
  id,
  name: id,
  owner: "SAISP",
  city: name,
  lat: middle.lat + north,
  lon: middle.lon,
  gap: 10,
  lastAt: AT,
  h1: 0,
  h6: 2,
  h24: 3,
});
const silent = {
  ...station("silent", "Osasco"),
  h1: null,
  h6: null,
  h24: null,
};
const level = (id: string, name: string): LevelStation => ({
  id,
  name: id,
  owner: "SAISP",
  city: name,
  lat: -23.5,
  lon: -46.8,
  gap: 10,
  lastAt: AT,
  trend: null,
  changeCm: null,
});
const warning = (id: string, cities: string[]): Warning => ({
  id,
  source: "inmet",
  event: "Chuvas Intensas",
  severity: 1,
  severityLabel: "Perigo Potencial",
  cities,
  startsAt: null,
  endsAt: null,
  firstSeenAt: AT,
  risks: [],
});
const status = { lastSuccessAt: AT, failing: false };
const failing = { lastSuccessAt: null, failing: true };

const now: NowResponse = {
  generatedAt: AT,
  snapshotAt: AT,
  stations: [station("here", "Osasco"), silent, station("sp", "São Paulo")],
  sources: [{ id: "rain", ...status }],
  levels: {
    status: failing,
    stations: [level("river", "Osasco"), level("other", "São Paulo")],
  },
  warnings: {
    inmet: status,
    cemaden: failing,
    statewide: true,
    items: [
      warning("both", ["3550308", city.code]),
      warning("away", ["3550308"]),
    ],
  },
  floods: { status, items: [] },
};

describe("cityView", () => {
  it("keeps only the city's stations, rivers and warnings", () => {
    expect(cityView(now, city)).toEqual({
      generatedAt: AT,
      snapshotAt: AT,
      sources: now.sources,
      stations: [station("here", "Osasco"), silent],
      nearest: [],
      levels: { status: failing, stations: [level("river", "Osasco")] },
      warnings: {
        inmet: status,
        cemaden: failing,
        statewide: true,
        items: [warning("both", [city.code])],
      },
    });
  });

  it("has no warnings where none names the city", () => {
    // With no city to look for, `warningsAt` would give them all.
    const elsewhere = cityNamed("Santos") as City;
    expect(cityView(now, elsewhere).warnings?.items).toEqual([]);
  });

  it("counts a silent station as the city's own", () => {
    const view = cityView(
      { ...now, stations: [silent, station("sp", "São Paulo")] },
      city,
    );
    expect(view.stations).toEqual([silent]);
    expect(view.stations[0]?.h24).toBeNull();
    expect(view.nearest).toEqual([]);
  });

  it("gives the three nearest to a city without a station", () => {
    const stations = [0.3, 0.1, 0.4, 0.2].map((north) =>
      station(String(north), "São Paulo", north),
    );
    const view = cityView({ ...now, stations }, city);
    expect(view.stations).toEqual([]);
    expect(view.nearest.map((n) => n.station.id)).toEqual([
      "0.1",
      "0.2",
      "0.3",
    ]);
    // A tenth of a degree of latitude.
    expect(view.nearest[0]?.km).toBeCloseTo(11.1, 1);
    expect(CityResponseSchema.parse(view)).toEqual(view);
  });

  it("leaves out levels and warnings it wasn't given", () => {
    const { levels: _l, warnings: _w, ...old } = now;
    const view = cityView(old, city);
    expect(view).not.toHaveProperty("levels");
    expect(view).not.toHaveProperty("warnings");
    expect(CityResponseSchema.parse(view)).toEqual(view);
  });
});
