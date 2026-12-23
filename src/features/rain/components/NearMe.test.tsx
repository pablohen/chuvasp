import { describe, expect, it } from "bun:test";
import { MantineProvider } from "@mantine/core";
import { renderToStaticMarkup } from "react-dom/server";
import { COVERAGE } from "~/features/floods/text";
import type { NearMeResult } from "../near-me";
import type { Flood, Station } from "../schemas";
import { NearMe } from "./NearMe";

const station: Station = {
  id: "1",
  name: "Teste",
  owner: "SAISP",
  city: "Guarulhos",
  lat: -23.45,
  lon: -46.53,
  gap: 10,
  lastAt: "2026-12-22T21:00:00.000Z",
  h1: 0,
  h6: 0,
  h24: 0,
};
const flood: Flood = {
  id: "f",
  day: "2026-12-22",
  zone: "Centro",
  district: "Sé",
  street: "R TESTE",
  direction: null,
  reference: null,
  startsAt: "2026-12-22T20:00:00.000Z",
  endsAt: null,
  open: true,
  passable: false,
  place: { precision: "intersection", at: [-46.63, -23.55] },
};
type Ok = Extract<NearMeResult, { kind: "ok" }>;
const render = (
  near: Partial<Ok>,
  floodTexts: { problem: string | null; none: string | null } | undefined,
) =>
  renderToStaticMarkup(
    <MantineProvider>
      <NearMe
        result={{
          kind: "ok",
          at: station,
          stations: [{ station, km: 1 }],
          floods: [],
          unplaced: 0,
          ...near,
        }}
        onPosition={() => {}}
        valueOf={() => "0 mm"}
        selected={undefined}
        onSelect={() => {}}
        nowMs={Date.parse("2026-12-22T21:00:00Z")}
        floodTexts={floodTexts}
        selectedFlood={undefined}
        onSelectFlood={() => {}}
      />
    </MantineProvider>,
  );
const count = (html: string) => html.split(COVERAGE).length - 1;

describe("NearMe", () => {
  it("says what the floods cover, also to screen readers", () => {
    const html = render(
      { floods: [{ flood, km: 12 }] },
      { problem: null, none: null },
    );
    expect(html).toContain("a 12,0 km");
    expect(count(html)).toBe(2);
    expect(html.indexOf("Alagamentos mais próximos")).toBeLessThan(
      html.lastIndexOf(COVERAGE),
    );
  });

  it("says so too when no flood is listed", () => {
    const none = "Nenhum alagamento registrado pelo CGE hoje.";
    const html = render({}, { problem: null, none });
    // Shown, and in the summary for screen readers.
    expect(html.split(none).length - 1).toBe(2);
    expect(count(html)).toBe(2);
    expect(html).not.toContain("Fora desta lista");
  });

  it("claims nothing about floods while CGE can't be read", () => {
    const problem = "Não foi possível consultar o CGE agora.";
    const html = render({}, { problem, none: null });
    expect(html).toContain(problem);
    expect(html).not.toContain("Nenhum alagamento");
    expect(count(html)).toBe(2);
  });

  it("leaves floods out for a response from before them", () => {
    const html = render({}, undefined);
    expect(html).not.toContain("lagamento");
    expect(count(html)).toBe(0);
  });
});
