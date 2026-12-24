import { describe, expect, it } from "bun:test";
import { cityNow } from "./use-city";

const AT = "2026-12-22T21:00:00.000Z";
const at = Date.parse(AT);

describe("cityNow", () => {
  it("is the moment of the data until the page has mounted", () => {
    expect(cityNow(AT, at + 60_000, null)).toBe(at);
  });

  it("then counts on from the server's time, whatever the browser's", () => {
    const slow = at - 3600_000;
    expect(cityNow(AT, slow, slow + 90_000)).toBe(at + 90_000);
    expect(cityNow(AT, slow, slow - 5_000)).toBe(at);
  });
});
