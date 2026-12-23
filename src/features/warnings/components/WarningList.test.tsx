import { describe, expect, it } from "bun:test";
import { MantineProvider } from "@mantine/core";
import { renderToStaticMarkup } from "react-dom/server";
import type { NowResponse, Warning } from "~/features/rain/schemas";
import { WarningList } from "./WarningList";

const NOW = Date.parse("2026-12-23T21:00:00Z");
const EMPTY =
  "Nenhum aviso de chuva ou deslizamento do INMET ou do Cemaden para a região.";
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
) =>
  renderToStaticMarkup(
    <MantineProvider>
      <WarningList
        warnings={{ inmet: ok, cemaden: ok, items: [], ...warnings }}
        nowMs={NOW}
        selected={selected}
        onSelect={() => {}}
      />
    </MantineProvider>,
  );

describe("WarningList", () => {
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
    expect(html).toContain("Nenhum aviso de chuva ou deslizamento em vigor.");
    expect(html).not.toContain(EMPTY);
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
