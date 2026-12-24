import { describe, expect, it } from "bun:test";
import { MantineProvider } from "@mantine/core";
import { renderToStaticMarkup } from "react-dom/server";
import type { Scope } from "~/features/area/regions";
import type { NowResponse, Warning } from "~/features/rain/schemas";
import { WarningList } from "./WarningList";

const NOW = Date.parse("2026-12-23T21:00:00Z");
const EMPTY =
  "Nenhum aviso de chuva ou deslizamento em vigor para a Grande São Paulo.";
const ok = { lastSuccessAt: "2026-12-23T20:45:00.000Z", failing: false };
const storm: Warning = {
  id: "inmet:28963",
  source: "inmet",
  event: "Tempestade",
  severity: 1,
  severityLabel: "Perigo Potencial",
  cities: ["3550308"],
  startsAt: "2026-12-23T12:00:00.000Z",
  endsAt: "2026-12-24T02:59:00.000Z",
  firstSeenAt: "2026-12-23T12:00:00.000Z",
  risks: [],
};

const render = (
  warnings: Partial<NonNullable<NowResponse["warnings"]>>,
  selected?: string,
  scope: Scope = "grande-sao-paulo",
  visitorCities: string[] = [],
) =>
  renderToStaticMarkup(
    <MantineProvider>
      <WarningList
        warnings={{
          inmet: ok,
          cemaden: ok,
          items: [],
          statewide: true,
          ...warnings,
        }}
        nowMs={NOW}
        selected={selected}
        onSelect={() => {}}
        scope={scope}
        onScope={() => {}}
        visitorCities={visitorCities}
      />
    </MantineProvider>,
  );

describe("WarningList", () => {
  it("never says none for a region the last read didn't cover", () => {
    const html = render({ statewide: undefined }, undefined, "campinas");
    expect(html).not.toContain("Nenhum aviso");
    expect(html).toContain("ainda não foram consultados");
  });

  it("lists a warning for a city beside the visitor as here", () => {
    // Cajamar, in Greater São Paulo, seen from Jundiaí.
    const items = [{ ...storm, cities: ["3509205"] }];
    const html = render({ items }, undefined, "campinas", [
      "3525904",
      "3509205",
    ]);
    expect(html).toContain("Cajamar");
    expect(html).not.toContain("Nenhum aviso");
    expect(html).not.toContain("outras regiões");
  });

  it("shows a warning in words, with its source", () => {
    const html = render({ items: [storm] });
    for (const text of [
      "Avisos oficiais",
      "Tempestade",
      "Perigo Potencial",
      "São Paulo",
      "Até 23 de dez., 23:59",
      "INMET",
      "<svg",
      'aria-pressed="false"',
    ])
      expect(html).toContain(text);
    expect(html).not.toContain(EMPTY);
  });

  const later: Warning = {
    ...storm,
    id: "inmet:28955",
    startsAt: "2026-12-25T03:00:00.000Z",
    endsAt: "2026-12-26T02:59:00.000Z",
  };

  it("folds away warnings that haven't started", () => {
    const html = render({ items: [storm, later] });
    expect(html).toContain("Próximos avisos (1)");
    expect(html).not.toContain("<details open");
    expect(html.indexOf("Até 23 de dez.")).toBeLessThan(
      html.indexOf("<details"),
    );
  });

  it("unfolds them when one is chosen", () => {
    expect(render({ items: [storm, later] }, later.id)).toMatch(
      /<details[^>]* open/,
    );
  });

  it("says when none has started yet", () => {
    const html = render({ items: [later] });
    expect(html).toContain(EMPTY);
    expect(html).toContain("Próximos avisos (1)");
  });

  describe("in a region", () => {
    const bauru: Warning = { ...storm, cities: ["3506003", "3514502"] };
    const NONE =
      "Nenhum aviso de chuva ou deslizamento em vigor para a região de Campinas.";
    const ELSEWHERE = "1 aviso em vigor em outras regiões do estado.";

    it("says there is none here, and how many elsewhere", () => {
      const html = render({ items: [bauru] }, undefined, "campinas");
      expect(html).toContain(NONE);
      expect(html).toContain(ELSEWHERE);
      expect(html).not.toContain("Tempestade");
    });

    it("says nothing of none while a source fails", () => {
      const failing = { ...ok, failing: true };
      const html = render(
        { inmet: failing, items: [bauru] },
        undefined,
        "campinas",
      );
      expect(html).not.toContain(NONE);
      expect(html).toContain("Não foi possível consultar o INMET agora.");
      expect(html).toContain(ELSEWHERE);
    });

    it("keeps a chosen warning from elsewhere, with all its cities", () => {
      const html = render({ items: [bauru] }, bauru.id, "campinas");
      expect(html).toContain("Bauru e Duartina");
      expect(html).toContain('aria-pressed="true"');
      // It isn't for this region, and is no longer one of the others.
      expect(html).toContain(NONE);
      expect(html).not.toContain(ELSEWHERE);
    });

    it("shows only the region's part of a wide warning", () => {
      const wide = { ...bauru, cities: ["3506003", "3509502"] };
      const html = render({ items: [wide] }, undefined, "campinas");
      expect(html).toContain(">Campinas<");
      expect(html).not.toContain("Bauru");
      expect(html).not.toContain(NONE);
    });
  });

  it("marks the chosen warning", () => {
    expect(render({ items: [storm] }, storm.id)).toContain(
      'aria-pressed="true"',
    );
  });

  it("says there are none only when both sources work", () => {
    expect(render({})).toContain(EMPTY);
    for (const status of [
      { ...ok, failing: true },
      { lastSuccessAt: null, failing: false },
    ]) {
      const html = render({ cemaden: status });
      expect(html).toContain("Não foi possível consultar o Cemaden agora.");
      expect(html).not.toContain(EMPTY);
    }
  });

  it("keeps a failing source's last warnings", () => {
    const html = render({ inmet: { ...ok, failing: true }, items: [storm] });
    expect(html).toContain("Tempestade");
    expect(html).toContain("Não foi possível consultar o INMET agora.");
  });

  it("treats ended warnings as none", () => {
    const endsAt = "2026-12-23T20:00:00.000Z";
    const html = render({ items: [{ ...storm, endsAt }] });
    expect(html).not.toContain("Tempestade");
    expect(html).toContain(EMPTY);
  });
});
