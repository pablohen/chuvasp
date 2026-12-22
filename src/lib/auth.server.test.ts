import { expect, it } from "bun:test";
import { isAuthorized } from "./auth.server";

const req = (h?: string) =>
  new Request("http://x", { headers: h ? { authorization: h } : {} });

it("accepts only the exact bearer secret", () => {
  expect(isAuthorized(req("Bearer s3cret"), "s3cret")).toBe(true);
  expect(isAuthorized(req("Bearer nope"), "s3cret")).toBe(false);
  expect(isAuthorized(req(), "s3cret")).toBe(false);
});

it("rejects everything when no secret is configured", () => {
  expect(isAuthorized(req("Bearer undefined"), undefined)).toBe(false);
  expect(isAuthorized(req("Bearer "), "")).toBe(false);
});
