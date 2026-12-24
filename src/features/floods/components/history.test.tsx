import { describe, expect, it } from "bun:test";
import { MantineProvider } from "@mantine/core";
import {
  createMemoryHistory,
  RouterContextProvider,
} from "@tanstack/react-router";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import type { Flood } from "~/features/rain/schemas";
import { getRouter } from "~/router";
import type {
  FloodDayResponse,
  FloodHistoryResponse,
} from "../history-schemas";
import { FloodDay } from "./FloodDay";
import { FloodHistory } from "./FloodHistory";

/** 23:30 on 2026-12-23 in Brasília. */
const NOW = Date.parse("2026-12-24T02:30:00Z");
const NONE = "Nenhum alagamento";
const UNREAD = "Este dia ainda não foi lido.";
const COVERAGE = "Só a cidade de São Paulo, e só o que foi informado ao CGE.";
const NOT_LISTED = "Uma rua que não aparece aqui também pode alagar.";
const RAIN_NOTE = "Chuva medida na estação mais próxima, não na rua.";
const NO_RAIN_YET = "A chuva deste dia ainda não foi consultada.";
const RETRY = "Tentar de novo";

// Links need a router, and a router outside the browser needs a history.
const router = getRouter();
router.update({ ...router.options, history: createMemoryHistory() });

const render = (page: ReactNode) =>
  renderToStaticMarkup(
    <MantineProvider>
      <RouterContextProvider router={router}>{page}</RouterContextProvider>
    </MantineProvider>,
  );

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

const dayPage = (
  day: string,
  data: Omit<FloodDayResponse, "day"> | undefined,
  error: Error | null = null,
) =>
  render(
    <FloodDay
      day={day}
      data={data && { day, ...data }}
      error={error}
      onRetry={() => {}}
      nowMs={NOW}
    />,
  );
const READ = "2026-12-17T15:00:00.000Z";

describe("FloodDay", () => {
  it("never takes an unread day for one without floods", () => {
    const html = dayPage("2026-12-16", { readAt: null, items: [] });
    expect(html).toContain(UNREAD);
    expect(html).not.toContain(NONE);
  });

  it("says when a day that was read had none", () => {
    const html = dayPage("2026-12-16", { readAt: READ, items: [] });
    expect(html).toContain("Nenhum alagamento registrado pelo CGE neste dia.");
    expect(html).not.toContain(UNREAD);
    expect(html).not.toContain("podem faltar alagamentos");
  });

  it("says when a past day was last read before it ended", () => {
    const early = "2026-12-17T01:00:00.000Z";
    expect(dayPage("2026-12-16", { readAt: early, items: [] })).toContain(
      "podem faltar alagamentos",
    );
  });

  it("doesn't say that today has none after an old read", () => {
    const at = (readAt: string) => dayPage("2026-12-23", { readAt, items: [] });
    expect(at("2026-12-24T02:20:00.000Z")).toContain(NONE);
    const old = at("2026-12-23T20:30:00.000Z");
    expect(old).not.toContain(NONE);
    expect(old).toContain(
      "Alagamentos desatualizados: última consulta há 6 h.",
    );
  });

  it("says on today's page that yesterday's floods are still open", () => {
    const readAt = "2026-12-24T02:20:00.000Z";
    const text = "17 alagamentos de ontem que o CGE ainda não encerrou";
    const html = dayPage("2026-12-23", { readAt, items: [], openBefore: 17 });
    expect(html).toContain(text);
    expect(html).toContain('href="/floods/2026-12-22"');
    expect(html).not.toContain(NONE);
    const items = [flood("A", { day: "2026-12-23", startsAt: readAt })];
    expect(dayPage("2026-12-23", { readAt, items, openBefore: 17 })).toContain(
      text,
    );
    // Received before midnight, for what was then today.
    expect(
      dayPage("2026-12-22", { readAt, items: [], openBefore: 17 }),
    ).not.toContain("de ontem");
    expect(
      dayPage("2026-12-23", { readAt, items: [], openBefore: 0 }),
    ).toContain(NONE);
  });

  it("tells loading and an error from an empty day", () => {
    const loading = dayPage("2026-12-16", undefined);
    const failed = dayPage("2026-12-16", undefined, new Error("HTTP 503"));
    expect(loading).toContain("Carregando alagamentos");
    expect(loading).not.toContain(RETRY);
    expect(failed).toContain("Não foi possível carregar os alagamentos.");
    expect(failed).toContain(RETRY);
    for (const html of [loading, failed]) {
      expect(html).not.toContain(NONE);
      expect(html).not.toContain(UNREAD);
    }
  });

  it("always says what the list covers", () => {
    for (const html of [
      dayPage("2026-12-16", undefined),
      dayPage("2026-12-16", { readAt: null, items: [] }),
      dayPage("2026-12-16", { readAt: READ, items: [flood("A")] }),
    ]) {
      expect(html).toContain(COVERAGE);
      expect(html).toContain(NOT_LISTED);
    }
  });

  it("shows a past day's open floods without an end, never as active", () => {
    const items = [
      flood("ABERTA", {
        day: "2026-12-22",
        startsAt: "2026-12-23T02:00:00.000Z",
      }),
      flood("FIM", {
        day: "2026-12-22",
        open: false,
        endsAt: "2026-12-22T22:00:00.000Z",
      }),
    ];
    const html = dayPage("2026-12-22", {
      readAt: "2026-12-23T15:00:00.000Z",
      items,
    });
    expect(html).toContain("2 alagamentos no dia");
    expect(html).toContain("Sem horário de fim informado");
    expect(html).toContain("1 alagamento encerrado<");
    expect(html).not.toMatch(/ativo/i);
  });

  it("shows today's as the map does", () => {
    const items = [
      flood("AGORA", {
        day: "2026-12-23",
        startsAt: "2026-12-24T01:00:00.000Z",
      }),
    ];
    const readAt = "2026-12-24T02:20:00.000Z";
    expect(dayPage("2026-12-23", { readAt, items })).toContain(
      "Ativo · intransitável",
    );
  });

  it("shows no map when no flood has a place", () => {
    const items = [flood("A", { place: { precision: "none" } })];
    const html = dayPage("2026-12-16", { readAt: READ, items });
    expect(html).toContain("1 alagamento sem local no mapa");
    expect(html).not.toContain("Carregando mapa");
    expect(
      dayPage("2026-12-16", { readAt: READ, items: [flood("A")] }),
    ).toContain("Carregando mapa");
  });

  it("shows the rain measured near each flood that has it", () => {
    const rain = {
      A: {
        station: "Córrego Itaquera",
        km: 0.6234,
        from: "2026-12-16T11:31:00.000Z",
        to: "2026-12-16T14:31:00.000Z",
        mm: 50,
      },
    };
    const place: Flood["place"] = { precision: "street", lines: [] };
    const items = [flood("A", { place }), flood("B")];
    const html = dayPage("2026-12-16", { readAt: READ, items, rain });
    expect(html).toContain(
      "choveu 50 mm na estação Córrego Itaquera, a 0,6 km ou mais.",
    );
    expect(html.split("Entre 8:31")).toHaveLength(2);
    expect(html.split(RAIN_NOTE)).toHaveLength(2);
    expect(html.indexOf(RAIN_NOTE)).toBeLessThan(html.indexOf("<section"));
    expect(html).not.toContain(NO_RAIN_YET);
  });

  it("says when a settled day's rain wasn't read yet, and only then", () => {
    const at = (day: string, rain?: FloodDayResponse["rain"]) =>
      dayPage(day, {
        readAt: "2026-12-24T02:20:00.000Z",
        items: [flood("A", { day })],
        rain,
      });
    expect(at("2026-12-21")).toContain(NO_RAIN_YET);
    expect(at("2026-12-21")).not.toContain(RAIN_NOTE);
    // Read, but with no gauge to speak for the flood.
    for (const html of [
      at("2026-12-21", {}),
      at("2026-12-22"),
      at("2026-12-23"),
    ]) {
      expect(html).not.toContain(NO_RAIN_YET);
      expect(html).not.toContain(RAIN_NOTE);
    }
    expect(dayPage("2026-12-16", { readAt: READ, items: [] })).not.toContain(
      NO_RAIN_YET,
    );
  });

  it("says when the day was last read", () => {
    expect(dayPage("2026-12-16", { readAt: READ, items: [] })).toContain(
      "Última leitura: 17 de dez. de 2026, 12:00 (Brasília)",
    );
  });

  it("names each mark in the legend", () => {
    const today = {
      day: "2026-12-23",
      startsAt: "2026-12-24T01:00:00.000Z",
    };
    const legendOf = (more: Partial<Flood>) => {
      const items = [flood("A", { ...today, ...more })];
      const html = dayPage("2026-12-23", {
        readAt: "2026-12-24T02:20:00.000Z",
        items,
      });
      // Between the day's total and its first group.
      return html.slice(html.indexOf("no dia<"), html.indexOf("<section"));
    };
    const labels = [
      "Intransitável",
      "Transitável",
      "Sem horário de fim",
      "Encerrado",
    ];
    for (const [more, label] of [
      [{}, "Intransitável"],
      [{ passable: true }, "Transitável"],
      [{ open: false }, "Sem horário de fim"],
      [{ open: false, endsAt: "2026-12-24T02:00:00.000Z" }, "Encerrado"],
    ] as const)
      expect(labels.filter((l) => legendOf(more).includes(`>${l}<`))).toEqual([
        label,
      ]);
  });

  it("links to the days around it, within the history", () => {
    const middle = dayPage("2026-12-16", undefined);
    expect(middle).toContain('href="/floods/2026-12-15"');
    expect(middle).toContain('aria-label="Dia anterior: 15 de dez. de 2026"');
    expect(middle).toContain('href="/floods/2026-12-17"');
    expect(dayPage("2025-01-01", undefined)).not.toContain("Dia anterior");
    expect(dayPage("2026-12-23", undefined)).not.toContain("Dia seguinte");
  });
});

const coverage = {
  from: "2025-01-01",
  to: "2026-12-23",
  read: 310,
  total: 722,
};
const historyPage = (
  data: Partial<FloodHistoryResponse> | undefined,
  error: Error | null = null,
) =>
  render(
    <FloodHistory
      data={data && { days: [], streets: [], coverage, ...data }}
      error={error}
      onRetry={() => {}}
    />,
  );

describe("FloodHistory", () => {
  it("shows the coverage, the days by month and the ranking in words", () => {
    const html = historyPage({
      days: [
        { day: "2026-12-16", count: 103 },
        { day: "2025-12-31", count: 1 },
      ],
      streets: [
        {
          street: "AV BRAZ LEME",
          district: "Casa Verde",
          days: 12,
          floods: 20,
        },
      ],
    });
    for (const text of [
      "De 1 de jan. de 2025 a 23 de dez. de 2026: 310 de 722 dias lidos.",
      "não se sabe se houve alagamentos neles",
      "Dezembro de 2026",
      'href="/floods/2026-12-16"',
      "16 de dez. de 2026: 103 alagamentos",
      "31 de dez. de 2025: 1 alagamento<",
      "Ruas com mais registros",
      "AV BRAZ LEME",
      "Em 12 dias, 20 alagamentos",
      COVERAGE,
      NOT_LISTED,
    ])
      expect(html).toContain(text);
    expect(html.indexOf("Dezembro de 2026")).toBeLessThan(
      html.indexOf("Dezembro de 2025"),
    );
  });

  it("stops explaining the unread days once there are none", () => {
    expect(historyPage({ coverage: { ...coverage, read: 722 } })).not.toContain(
      "não se sabe",
    );
  });

  it("claims nothing while no day was read", () => {
    const html = historyPage({ coverage: { ...coverage, read: 0 } });
    expect(html).toContain("0 de 722 dias lidos.");
    expect(html).not.toContain(NONE);
  });

  it("tells loading and an error from an empty history", () => {
    const loading = historyPage(undefined);
    const failed = historyPage(undefined, new Error("HTTP 503"));
    expect(loading).toContain("Carregando alagamentos");
    expect(failed).toContain(RETRY);
    for (const html of [loading, failed]) {
      expect(html).not.toContain(NONE);
      expect(html).toContain(COVERAGE);
      expect(html).toContain(NOT_LISTED);
    }
  });
});
