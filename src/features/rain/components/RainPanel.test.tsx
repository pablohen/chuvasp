import { describe, expect, it } from "bun:test";
import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  RouterContextProvider,
} from "@tanstack/react-router";
import type { ComponentProps } from "react";
import type { Flood, Station, Warning } from "../schemas";
import { renderToStaticMarkup } from "react-dom/server";
import { cityNamed } from "~/features/area/cities";
import { getRouter } from "~/router";
import { RainPanel } from "./RainPanel";

const at = "2026-12-22T21:00:00.000Z";
// For the links: on the server, a router has no history of its own.
const router = getRouter();
router.update({ ...router.options, history: createMemoryHistory() });
type Areas = Pick<
  ComponentProps<typeof RainPanel>,
  | "showAreas"
  | "areasFailed"
  | "nearOpen"
  | "chosenFlood"
  | "data"
  | "error"
  | "scope"
  | "visitorCities"
  | "city"
  | "selected"
  | "cityNote"
  | "warning"
  | "warningAreaFailed"
>;
const render = (props: Partial<Areas> = {}) =>
  renderToStaticMarkup(
    <QueryClientProvider client={new QueryClient()}>
      <MantineProvider>
        <RouterContextProvider router={router}>
          <RainPanel
            data={{
              generatedAt: at,
              snapshotAt: at,
              stations: [],
              sources: [],
              floods: {
                status: { lastSuccessAt: at, failing: false },
                items: [],
              },
            }}
            error={null}
            refreshFailed={false}
            loading={false}
            onRetry={() => {}}
            nowMs={Date.parse(at)}
            window={1}
            onWindowChange={() => {}}
            valueOf={() => ""}
            selected={undefined}
            onSelect={() => {}}
            nearMe={(above) => (
              <>
                <i>PERTO</i>
                {above}
                <i>RESULTADOS</i>
              </>
            )}
            nearOpen={false}
            visitorCities={[]}
            city={undefined}
            cityNote={null}
            chosenFlood={undefined}
            search={<i>BUSCA</i>}
            showLevels={false}
            onShowLevels={() => {}}
            showAreas={false}
            onShowAreas={() => {}}
            areasFailed={false}
            onRetryAreas={() => {}}
            scope="grande-sao-paulo"
            onScope={() => {}}
            warning={undefined}
            warningAreaFailed={false}
            onRetryWarningArea={() => {}}
            onWarning={() => {}}
            showFloods
            onShowFloods={() => {}}
            flood={undefined}
            onFlood={() => {}}
            onReleaseFlood={() => {}}
            reveal={null}
            {...props}
          />
        </RouterContextProvider>
      </MantineProvider>
    </QueryClientProvider>,
  );

const ok = { lastSuccessAt: at, failing: false };
const warning: Warning = {
  id: "inmet:1",
  source: "inmet",
  event: "Tempestade",
  severity: 2,
  severityLabel: "Perigo",
  cities: ["3550308"],
  startsAt: null,
  endsAt: null,
  firstSeenAt: at,
  risks: [],
};
const withWarnings = (items: Warning[], inmet = ok) => ({
  generatedAt: at,
  snapshotAt: at,
  stations: [],
  sources: [],
  warnings: { inmet, cemaden: ok, items },
});

describe("RainPanel in a region", () => {
  const station = (id: string, city: string, h1: number | null): Station => ({
    id,
    name: `Posto ${id}`,
    owner: "SAISP",
    city,
    lat: -23,
    lon: -47,
    gap: 10,
    lastAt: at,
    h1,
    h6: h1,
    h24: h1,
  });
  const data = {
    generatedAt: at,
    snapshotAt: at,
    stations: [
      station("A", "Campinas", 3),
      station("B", "Piracicaba", 0),
      station("C", "Campinas", null),
      station("D", "Osasco", 9),
    ],
    sources: [],
    floods: { status: { lastSuccessAt: at, failing: false }, items: [] },
  };
  const NO_DATA = "Alagamentos: só há dados da cidade de São Paulo.";

  it("lists and counts only its stations", () => {
    const html = render({ data, scope: "campinas" });
    expect(html).toContain("Posto A");
    expect(html).not.toContain("Posto D");
    expect(html).toContain(
      "2 estações com dados e 1 sem dados nesta janela, na região de Campinas.",
    );
    expect(render({ data, scope: "state" })).toContain(
      "3 estações com dados e 1 sem dados nesta janela, no estado de São Paulo.",
    );
    expect(render({ data })).toContain(
      "1 estação com dados e 0 sem dados nesta janela, na Grande São Paulo.",
    );
  });

  it("replaces the flood list outside the capital's region", () => {
    const html = render({ data, scope: "campinas" });
    expect(html).toContain(NO_DATA);
    expect(html).not.toContain("Nenhum alagamento");
    for (const scope of ["grande-sao-paulo", "state"] as const) {
      expect(render({ data, scope })).not.toContain(NO_DATA);
      expect(render({ data, scope })).toContain("Nenhum alagamento");
    }
  });

  it("never says that it didn't rain where there is no station", () => {
    const html = render({ data, scope: "marilia" });
    expect(html).toContain("Nenhuma estação nesta região.");
    expect(html).not.toContain("registrou chuva");
    expect(html).not.toContain("0 estações");
  });

  it("offers the regions right after the search, and the city's note", () => {
    const note = "Nenhuma estação de chuva em Guaraci.";
    const html = render({ data, scope: "campinas", cityNote: note });
    expect(html).toContain("Chuva em São Paulo");
    expect(html).toContain("Todo o estado");
    expect(html).toMatch(/<option[^>]*value="campinas"[^>]*selected/);
    const order = ["BUSCA", "Região", note, "PERTO"].map((t) =>
      html.indexOf(t),
    );
    expect(order).toEqual(order.toSorted((a, b) => a - b));
    expect(order).not.toContain(-1);
  });
});

describe("RainPanel", () => {
  it("leads to the warnings from above what is near", () => {
    const html = render({ nearOpen: true, data: withWarnings([warning]) });
    const line = html.indexOf("1 aviso oficial em vigor");
    expect(line).toBeGreaterThan(-1);
    expect(line).toBeLessThan(html.indexOf("RESULTADOS"));
    // Right above the section itself, there is nothing to lead to.
    expect(render({ data: withWarnings([warning]) })).not.toContain(
      "aviso oficial em vigor",
    );
  });

  it("counts there only the warnings for the visitor's city", () => {
    const other = { ...warning, id: "inmet:2", cities: ["3506003"] };
    const data = withWarnings([warning, other]);
    const props = { nearOpen: true, data, scope: "bauru" as const };
    expect(render({ ...props, visitorCities: ["3506003"] })).toContain(
      "1 aviso oficial em vigor",
    );
    expect(render(props)).toContain("2 avisos oficiais em vigor");
    // In Bauru's region, but not for the visitor's city.
    expect(render({ ...props, visitorCities: ["3514502"] })).not.toContain(
      "oficial em vigor",
    );
  });

  it("says there that the warnings couldn't be read", () => {
    const failing = { ...ok, failing: true };
    const html = render({ nearOpen: true, data: withWarnings([], failing) });
    const line = html.indexOf(
      "Não foi possível consultar todos os avisos oficiais.",
    );
    expect(line).toBeGreaterThan(-1);
    expect(line).toBeLessThan(html.indexOf("RESULTADOS"));
    expect(html).not.toContain("Nenhum aviso");
  });

  it("shows the chosen flood above what is near", () => {
    const chosenFlood: Flood = {
      id: "f",
      day: "2026-12-22",
      zone: "Centro",
      district: "Sé",
      street: "R ESCOLHIDA",
      direction: null,
      reference: null,
      startsAt: at,
      endsAt: null,
      open: true,
      passable: false,
      place: { precision: "intersection", at: [-46.63, -23.55] },
    };
    const html = render({ nearOpen: true, chosenFlood });
    expect(html.indexOf("R ESCOLHIDA")).toBeGreaterThan(-1);
    expect(html.indexOf("R ESCOLHIDA")).toBeLessThan(
      html.indexOf("RESULTADOS"),
    );
    // The list below shows it already.
    expect(render({ chosenFlood })).not.toContain("R ESCOLHIDA");
  });

  it("says when the chosen warning's area couldn't load", () => {
    const FAILED = "Não foi possível mostrar a área do aviso.";
    const data = withWarnings([warning]);
    const failed = { data, warningAreaFailed: true };
    const html = render({ ...failed, warning: warning.id });
    expect(html).toContain(FAILED);
    expect(html).toContain("Tentar de novo");
    expect(render(failed)).not.toContain(FAILED);
    expect(render({ data, warning: warning.id })).not.toContain(FAILED);
  });

  it("leads to the chosen city's page, unless Perto de mim is open", () => {
    const city = cityNamed("Campinas");
    expect(render({ city })).toMatch(
      /<a[^>]*href="\/cities\/campinas"[^>]*>Ver a página de Campinas<\/a>/,
    );
    expect(render()).not.toContain('href="/cities/');
    expect(render({ city, nearOpen: true })).not.toContain('href="/cities/');
  });

  it("leads to the city of the station tapped on the map", () => {
    const selected: Station = {
      id: "1",
      name: "Vila Rica",
      owner: "CEMADEN",
      city: "Campinas",
      lat: -22.9,
      lon: -47.06,
      gap: 10,
      lastAt: at,
      h1: 0,
      h6: 0,
      h24: 0,
    };
    const LINK = /href="\/cities\/campinas"[^>]*>Ver a página de Campinas</g;
    const html = render({ selected });
    expect(html.match(LINK)).toHaveLength(1);
    // Before the chart, or phones would hide it under the panel's edge.
    expect(html.search(LINK)).toBeLessThan(html.indexOf("histórico"));
    // Beside what is near the visitor, it would tell the server their city.
    expect(render({ selected, nearOpen: true })).not.toContain(
      'href="/cities/',
    );
    // Once is enough when that city was also searched for.
    const city = cityNamed("Campinas");
    expect(render({ selected, city }).match(LINK)).toHaveLength(1);
    expect(render({ selected, city: cityNamed("Santos") })).toMatch(LINK);
    expect(render({ selected: { ...selected, city: "?" } })).not.toContain(
      'href="/cities/',
    );
  });

  it("offers what is near right after the search", () => {
    const html = render();
    const order = ["BUSCA", "PERTO", "Alagamentos"].map((t) => html.indexOf(t));
    expect(order).toEqual(order.toSorted((a, b) => a - b));
    expect(order).not.toContain(-1);
  });

  it("says what the estimated areas are, and aren't, while they show", () => {
    const LABEL = "Áreas de inundação estimadas";
    const NOTE =
      "Só para a capital: estimativa da Prefeitura de São Paulo para uma chuva que ocorre, em média, uma vez a cada 100 anos. Não mostra onde está alagado agora, e fora dela também pode alagar. Só nas bacias já estudadas pela Prefeitura.";
    expect(render()).toContain(LABEL);
    expect(render()).not.toContain("estimativa da Prefeitura");
    expect(render({ showAreas: true })).toContain(NOTE);
    const UNKNOWN = "Nesta região não há estimativa";
    expect(render({ showAreas: true })).not.toContain(UNKNOWN);
    expect(render({ showAreas: true, scope: "campinas" })).toContain(UNKNOWN);
  });

  it("keeps the areas' switch and note without readings", () => {
    const empty = {
      generatedAt: at,
      snapshotAt: null,
      stations: [],
      sources: [],
    };
    for (const props of [
      { data: undefined, error: new Error("HTTP 500") },
      { data: undefined },
      { data: empty },
    ]) {
      const off = render(props);
      expect(off).toContain("Áreas de inundação estimadas");
      expect(off).not.toContain("estimativa da Prefeitura");
      const on = render({ ...props, showAreas: true, areasFailed: true });
      expect(on).toContain("estimativa da Prefeitura");
      expect(on).toContain("Só nas bacias já estudadas pela Prefeitura.");
      expect(on).toContain("Carregar as áreas de novo");
    }
  });

  it("says when an image of them failed, only while they show", () => {
    const FAILED =
      "Parte das áreas estimadas não carregou: o mapa está incompleto.";
    expect(render({ showAreas: true })).not.toContain(FAILED);
    expect(render({ areasFailed: true })).not.toContain(FAILED);
    const html = render({ showAreas: true, areasFailed: true });
    expect(html).toContain(FAILED);
    expect(html).toContain("Carregar as áreas de novo");
  });
});
