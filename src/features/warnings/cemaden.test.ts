import { describe, expect, it } from "bun:test";
import { parseCemaden } from "./cemaden";
import otherStates from "./fixtures/cemaden-other-states.json";
import fixture from "./fixtures/cemaden-alert.json";
import empty from "./fixtures/cemaden-empty.json";

const NOW = new Date("2026-12-15T02:15:00Z");
/** Only the recorded alert, with some fields changed. */
const parseOne = (changes: Record<string, unknown>) =>
  parseCemaden(
    { ...fixture, alertas: [{ ...fixture.alertas[0], ...changes }] },
    NOW,
  );

describe("parseCemaden", () => {
  it("reads an alert", () => {
    expect(parseCemaden(fixture, NOW)).toEqual([
      {
        id: "cemaden:3890",
        source: "cemaden",
        event: "Movimentos de Massa",
        severity: 1,
        severityLabel: "Moderado",
        cities: ["3516408"],
        startsAt: new Date("2026-12-15T02:08:03.459Z"),
        endsAt: null,
        risks: [],
      },
    ]);
  });

  it("reads flood alerts and every level", () => {
    const read = (nivel: string) => {
      const [w] = parseOne({ evento: `Risco Hidrológico - ${nivel}`, nivel });
      return [w?.event, w?.severity, w?.severityLabel];
    };
    expect(read("Moderado")).toEqual(["Risco Hidrológico", 1, "Moderado"]);
    expect(read("Alto")).toEqual(["Risco Hidrológico", 2, "Alto"]);
    expect(read("Muito Alto")).toEqual(["Risco Hidrológico", 3, "Muito Alto"]);
    expect(read("Extremo")).toEqual(["Risco Hidrológico", 2, "Extremo"]);
  });

  it("keeps an alert whose creation time it can't read", () => {
    for (const datahoracriacao of [undefined, null, "", "14/12/2026", 5]) {
      const [warning] = parseOne({ datahoracriacao });
      expect(warning?.id).toBe("cemaden:3890");
      expect(warning?.startsAt).toBeNull();
    }
  });

  it("keeps the whole state, but not closed alerts or other states", () => {
    expect(parseOne({ status: 0 })).toEqual([]);
    expect(parseOne({ codibge: 3509502 })[0]?.cities).toEqual(["3509502"]);
    const now = new Date("2026-12-24T12:00:00Z");
    expect(parseCemaden(otherStates, now)).toEqual([]);
  });

  it("accepts no alerts only from a recent feed", () => {
    const at = (iso: string) => () => parseCemaden(empty, new Date(iso));
    expect(at("2026-12-23T20:50:00Z")()).toEqual([]);
    expect(at("2026-12-23T23:48:02Z")()).toEqual([]);
    expect(at("2026-12-23T23:48:03Z")).toThrow();
    expect(at("2026-12-23T17:48:01Z")).toThrow();
  });

  it("throws on a strange response", () => {
    const bad = (raw: unknown) => () => parseCemaden(raw, NOW);
    expect(bad({ alertas: [] })).toThrow();
    expect(bad({ alertas: [], atualizado: "ontem" })).toThrow();
    expect(bad({ alertas: [], atualizado: "2026-12-15 02:10:01" })).toThrow();
    expect(bad({ atualizado: fixture.atualizado })).toThrow();
    expect(() => parseOne({ codibge: undefined })).toThrow();
    expect(() => parseOne({ status: undefined })).toThrow();
  });
});
