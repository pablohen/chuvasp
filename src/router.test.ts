import { describe, expect, it } from "bun:test";
import { getRouter } from "./router";

describe("station links", () => {
  const { stringifySearch, parseSearch } = getRouter().options;

  it("writes numeric ids without quotes", () => {
    expect(stringifySearch({ station: "1392", h: 24 })).toBe(
      "?station=1392&h=24",
    );
  });

  it("still opens links shared with quotes", () => {
    expect(parseSearch("?station=%221392%22")).toEqual({ station: "1392" });
  });
});
