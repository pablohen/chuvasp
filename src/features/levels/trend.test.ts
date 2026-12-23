import { describe, expect, it } from "bun:test";
import { levelTrend } from "./trend";

/** The last hour at `h1`, after two hours at `before`; six readings an hour. */
const change = (before: number, h1: number) =>
  levelTrend(
    { value: h1, qtd: 6 },
    { value: (before * 12 + h1 * 6) / 18, qtd: 18 },
  );

describe("levelTrend", () => {
  it("compares the last hour with the two before it", () => {
    expect(levelTrend({ value: 130, qtd: 6 }, { value: 110, qtd: 18 })).toEqual(
      { trend: "rising", deltaCm: 30 },
    );
  });

  it("weighs each window by its readings", () => {
    // (100 * 4 - 130 * 1) / 3 = 90
    expect(levelTrend({ value: 130, qtd: 1 }, { value: 100, qtd: 4 })).toEqual({
      trend: "rising",
      deltaCm: 40,
    });
  });

  it("needs 10 cm to call it a change", () => {
    expect(change(0, 12).trend).toBe("rising");
    expect(change(0, 9).trend).toBe("steady");
    expect(change(0, -9).trend).toBe("steady");
    expect(change(0, -12).trend).toBe("falling");
    expect(levelTrend({ value: 10, qtd: 1 }, { value: 5, qtd: 2 }).trend).toBe(
      "rising",
    );
    expect(
      levelTrend({ value: -10, qtd: 1 }, { value: -5, qtd: 2 }).trend,
    ).toBe("falling");
  });

  it("judges the change as it is shown, in whole centimetres", () => {
    expect(change(0, 9.6)).toEqual({ trend: "rising", deltaCm: 10 });
    expect(change(0, -9.6)).toEqual({ trend: "falling", deltaCm: -10 });
    expect(change(0, 9.4)).toEqual({ trend: "steady", deltaCm: 9 });
  });

  it("has no trend without both windows", () => {
    const none = { trend: null, deltaCm: null };
    const w = { value: 100, qtd: 6 };
    expect(levelTrend(undefined, w)).toEqual(none);
    expect(levelTrend(w, undefined)).toEqual(none);
    expect(levelTrend(undefined, undefined)).toEqual(none);
  });

  it("has no trend without readings before the last hour", () => {
    const none = { trend: null, deltaCm: null };
    expect(levelTrend({ value: 1, qtd: 6 }, { value: 1, qtd: 6 })).toEqual(
      none,
    );
    expect(levelTrend({ value: 1, qtd: 6 }, { value: 1, qtd: 5 })).toEqual(
      none,
    );
  });

  it("has no trend when the sensor jumps by more than 10 m", () => {
    const none = { trend: null, deltaCm: null };
    expect(change(0, 1100)).toEqual(none);
    expect(change(0, -1100)).toEqual(none);
    expect(change(0, 900).trend).toBe("rising");
  });
});
