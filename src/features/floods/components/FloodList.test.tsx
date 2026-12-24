import { describe, expect, it } from "bun:test";
import { MantineProvider } from "@mantine/core";
import { renderToStaticMarkup } from "react-dom/server";
import type { Flood, NowResponse } from "~/features/rain/schemas";
import { FloodList } from "./FloodList";

const NOW = Date.parse("2026-12-16T21:00:00Z");
const NONE = "Nenhum alagamento";
const COVERAGE = "Só a cidade de São Paulo, e só o que foi informado ao CGE.";
const ok = { lastSuccessAt: "2026-12-16T20:55:00.000Z", failing: false };
const flood = (id: string, rest: Partial<Flood> = {}): Flood => ({
  id,
  day: "2026-12-16",
  zone: "Zona Norte",
  district: "Casa Verde",
  street: `R ${id}`,
  direction: null,
  reference: null,
  startsAt: "2026-12-16T19:00:00.000Z",
  endsAt: null,
  open: true,
  passable: false,
  place: { precision: "intersection", at: [-46.6, -23.5] },
  ...rest,
});
const ended = (id: string) =>
  flood(id, { open: false, endsAt: "2026-12-16T20:16:00.000Z" });

const render = (
  floods: Partial<NonNullable<NowResponse["floods"]>>,
  { selected, shown = true }: { selected?: string; shown?: boolean } = {},
) =>
  renderToStaticMarkup(
    <MantineProvider>
      <FloodList
        floods={{ status: ok, items: [], ...floods }}
        nowMs={NOW}
        shown={shown}
        onShown={() => {}}
        selected={selected}
        onSelect={() => {}}
        reveal={null}
      />
    </MantineProvider>,
  );

describe("FloodList", () => {
  it("shows a flood in words, always with what the list covers", () => {
    const html = render({ items: [flood("SAMARITA")] });
    for (const text of [
      "Alagamentos",
      "R SAMARITA",
      "Casa Verde",
      "Ativo · intransitável",
      "Início às 16:00",
      COVERAGE,
    ])
      expect(html).toContain(text);
    expect(html).not.toContain(NONE);
    expect(render({})).toContain(COVERAGE);
  });

  it("says there are none only after a recent read", () => {
    expect(render({})).toContain("Nenhum alagamento registrado pelo CGE hoje.");
    for (const [status, problem] of [
      [
        { ...ok, failing: true },
        "A última consulta ao CGE falhou ou ficou incompleta: podem faltar alagamentos.",
      ],
      [
        { lastSuccessAt: null, failing: false },
        "Não foi possível consultar o CGE agora.",
      ],
    ] as const)
      for (const items of [[], [ended("A")]]) {
        const html = render({ status, items });
        expect(html).toContain(problem);
        expect(html).toContain(COVERAGE);
        expect(html).not.toContain(NONE);
      }
  });

  it("puts active floods before ended ones", () => {
    const html = render({ items: [ended("FIM"), flood("AGORA")] });
    expect(html.indexOf("R AGORA")).toBeLessThan(html.indexOf("R FIM"));
  });

  it("keeps the 5 latest ended floods in view and folds the rest", () => {
    const some = ["A", "B", "C", "D", "E"].map(ended);
    expect(render({ items: some })).not.toContain("<details");
    const html = render({ items: [...some, ended("F"), flood("AGORA")] });
    const fold = html.indexOf("<details");
    expect(html).toContain("Mais 1 alagamento encerrado hoje<");
    expect(html).not.toMatch(/<details[^>]* open/);
    for (const id of ["AGORA", "A<", "E<"])
      expect(html.indexOf(`R ${id}`)).toBeLessThan(fold);
    expect(html.indexOf("R F<")).toBeGreaterThan(fold);
  });

  it("unfolds them when one is chosen", () => {
    const items = ["A", "B", "C", "D", "E", "F"].map(ended);
    const html = render({ items }, { selected: "F" });
    expect(html).toMatch(/<details[^>]* open/);
    expect(html).toContain('aria-pressed="true"');
  });

  it("folds active floods after the first 5, and always says how many", () => {
    const items = ["A", "B", "C", "D", "E", "F", "G"].map((id, i) =>
      flood(id, { startsAt: `2026-12-16T19:0${9 - i}:00.000Z` }),
    );
    const html = render({ items });
    const fold = html.indexOf("<details");
    expect(html).toContain("7 alagamentos ativos");
    expect(html.indexOf("7 alagamentos ativos")).toBeLessThan(fold);
    expect(html).toContain("Mais 2 alagamentos ativos");
    expect(html.indexOf("R E<")).toBeLessThan(fold);
    expect(html.indexOf("R F<")).toBeGreaterThan(fold);
    expect(html).not.toMatch(/<details[^>]* open/);
    expect(render({ items }, { selected: "G" })).toMatch(/<details[^>]* open/);
    expect(render({ items }, { selected: "A" })).not.toMatch(
      /<details[^>]* open/,
    );
    expect(render({ items: items.slice(0, 6) })).toContain(
      "Mais 1 alagamento ativo<",
    );
    expect(render({ items: items.slice(0, 5) })).not.toContain("<details");
  });

  it("folds floods without an end the same way", () => {
    const items = ["A", "B", "C", "D", "E", "F"].map((id) =>
      flood(id, { open: false }),
    );
    expect(render({ items })).toContain(
      "Mais 1 alagamento sem horário de fim<",
    );
  });

  it("counts yesterday's open floods, and never says there are none", () => {
    const old = (id: string) =>
      flood(id, { day: "2026-12-15", startsAt: "2026-12-15T12:00:00.000Z" });
    const count = "2 alagamentos de ontem sem horário de fim";
    const items = [old("A"), old("B")];
    for (const [status, more] of [
      [ok, []],
      [{ ...ok, failing: true }, []],
      [{ ...ok, lastSuccessAt: "2026-12-16T02:59:00.000Z" }, []],
      [ok, [flood("AGORA")]],
      [ok, [ended("FIM")]],
    ] as const) {
      const html = render({ status, items: [...items, ...more] });
      expect(html.split(count)).toHaveLength(2);
      expect(html).not.toContain(NONE);
      expect(html).toContain("Sem horário de fim informado");
    }
  });

  it("says when a street is all that is known", () => {
    const place: Flood["place"] = { precision: "street", lines: [] };
    expect(render({ items: [flood("A", { place })] })).toContain(
      "Local aproximado: o ponto exato nesta rua não é conhecido.",
    );
  });

  it("counts floods without a place, which can't be chosen", () => {
    const none = { place: { precision: "none" } } as const;
    const html = render({ items: [flood("A", none), flood("B", none)] });
    expect(html).toContain("2 alagamentos sem local no mapa");
    expect(html).toContain("Sem local no mapa");
    expect(html).not.toContain("aria-pressed");
  });
});
