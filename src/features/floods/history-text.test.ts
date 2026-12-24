import { describe, expect, it } from "bun:test";
import type { Flood } from "~/features/rain/schemas";
import {
  byMonth,
  coverageText,
  dayText,
  floodsOfDay,
  neighbours,
  readText,
  serverNow,
  timesText,
} from "./history-text";
import { floodStatus, startText } from "./text";

/** 23:30 on 2026-12-23 in Brasília. */
const NOW = Date.parse("2026-12-24T02:30:00Z");

describe("neighbours", () => {
  it("crosses months and years", () => {
    expect(neighbours("2026-01-01", NOW)).toEqual({
      before: "2025-12-31",
      after: "2026-01-02",
    });
  });

  it("stops at 2025-01-01 and at today", () => {
    expect(neighbours("2025-01-01", NOW)).toEqual({
      before: null,
      after: "2025-01-02",
    });
    expect(neighbours("2026-12-23", NOW)).toEqual({
      before: "2026-12-22",
      after: null,
    });
  });
});

describe("texts", () => {
  it("names a day by its own date, never the one before", () => {
    expect(dayText("2025-01-01")).toBe("1 de jan. de 2025");
    expect(dayText("2026-12-16", "long")).toBe("16 de dezembro de 2026");
  });

  it("says how much of the history was read", () => {
    const coverage = { from: "2025-01-01", to: "2026-12-23", total: 722 };
    expect(coverageText({ ...coverage, read: 310 })).toBe(
      "De 1 de jan. de 2025 a 23 de dez. de 2026: 310 de 722 dias lidos.",
    );
  });

  it("dates a read in Brasília, with the year", () => {
    expect(readText("2026-12-24T02:30:00.000Z")).toBe(
      "Última leitura: 23 de dez. de 2026, 23:30 (Brasília)",
    );
  });

  it("says how often a street flooded, in words", () => {
    expect(timesText({ days: 12, floods: 20 })).toBe(
      "Em 12 dias, 20 alagamentos",
    );
    expect(timesText({ days: 1, floods: 1 })).toBe("Em 1 dia, 1 alagamento");
  });
});

describe("byMonth", () => {
  it("groups the days, newest first, and adds up their floods", () => {
    const days = [
      { day: "2026-12-16", count: 103 },
      { day: "2026-12-01", count: 2 },
      { day: "2025-12-31", count: 1 },
    ];
    expect(byMonth(days)).toEqual([
      {
        month: "2026-12",
        title: "Dezembro de 2026",
        floods: 105,
        days: days.slice(0, 2),
      },
      {
        month: "2025-12",
        title: "Dezembro de 2025",
        floods: 1,
        days: days.slice(2),
      },
    ]);
  });
});

describe("serverNow", () => {
  const read = { readAt: "2026-12-24T02:20:00.000Z" };
  const response = { ...read, generatedAt: "2026-12-24T02:30:00.000Z" };
  const minute = 60_000;

  it("follows the server's clock, however wrong the browser's is", () => {
    for (const skew of [-26, 0, 26]) {
      const received = NOW + skew * 60 * minute;
      expect(serverNow(response, received, received + minute)).toBe(
        NOW + minute,
      );
    }
  });

  it("without the server's time, is never before the last read", () => {
    const readMs = Date.parse(read.readAt);
    expect(serverNow(read, NOW, readMs - 26 * 60 * minute)).toBe(readMs);
    expect(serverNow(read, NOW, NOW)).toBe(NOW);
    expect(serverNow({ readAt: null }, NOW, NOW)).toBe(NOW);
    expect(serverNow(undefined, 0, NOW)).toBe(NOW);
  });
});

describe("floodsOfDay", () => {
  const flood = (rest: Partial<Flood> = {}): Flood => ({
    id: "a",
    day: "2026-12-22",
    zone: "Zona Norte",
    district: "Casa Verde",
    street: "R A",
    direction: null,
    reference: null,
    startsAt: "2026-12-22T22:00:00.000Z",
    endsAt: null,
    open: true,
    passable: false,
    place: { precision: "none" },
    ...rest,
  });

  it("never calls a past day's flood active, even hours after it began", () => {
    // Began less than 24 hours ago, and CGE still says "ativo".
    const now = Date.parse("2026-12-23T04:00:00Z");
    const { floods, atMs } = floodsOfDay("2026-12-22", [flood()], now);
    expect(floodStatus(floods[0]!, atMs)).toBe("Sem horário de fim informado");
    expect(startText(floods[0]!, atMs)).toBe("Início às 19:00");
  });

  it("doesn't call a flood ended before its end", () => {
    const late = flood({ endsAt: "2026-12-23T04:00:00.000Z" });
    const at = (now: string) => {
      const day = floodsOfDay("2026-12-22", [late], Date.parse(now));
      return floodStatus(day.floods[0]!, day.atMs);
    };
    expect(at("2026-12-23T03:30:00Z")).toBe("Ativo · intransitável");
    expect(at("2026-12-23T04:00:00Z")).toBe("Encerrado em 23 de dez., 01:00");
  });

  it("dates an end after midnight", () => {
    const late = flood({ open: false, endsAt: "2026-12-23T04:00:00.000Z" });
    const { floods, atMs } = floodsOfDay("2026-12-22", [late], NOW);
    expect(floodStatus(floods[0]!, atMs)).toBe(
      "Encerrado em 23 de dez., 01:00",
    );
  });

  it("leaves today as the map shows it", () => {
    const today = flood({
      day: "2026-12-23",
      startsAt: "2026-12-24T01:00:00.000Z",
    });
    const { floods, atMs } = floodsOfDay("2026-12-23", [today], NOW);
    expect(atMs).toBe(NOW);
    expect(floodStatus(floods[0]!, atMs)).toBe("Ativo · intransitável");
  });
});
