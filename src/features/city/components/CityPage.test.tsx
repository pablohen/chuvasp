import { describe, expect, it } from "bun:test";
import { MantineProvider } from "@mantine/core";
import {
  createMemoryHistory,
  RouterContextProvider,
} from "@tanstack/react-router";
import { renderToStaticMarkup } from "react-dom/server";
import { type City, cityNamed } from "~/features/area/cities";
import { COVERAGE, FLOODS_UNKNOWN } from "~/features/floods/text";
import { NO_RISK_JUDGEMENT } from "~/features/levels/text";
import type { LevelStation, Station, Warning } from "~/features/rain/schemas";
import { USUAL_NOTE } from "~/features/month/text";
import { getRouter } from "~/router";
import type { CityResponse, RainMonth } from "../schemas";
import { CityPage } from "./CityPage";

const AT = "2026-12-22T21:00:00.000Z";
const NOW = Date.parse("2026-12-22T21:05:00Z");
const OLD = "2026-12-22T19:00:00.000Z";
const NO_WARNING =
  "Nenhum aviso de chuva ou deslizamento em vigor para Campinas.";

const station = (rest: Partial<Station> = {}): Station => ({
  id: "1",
  name: "Taquaral",
  owner: "Cemaden",
  city: "Campinas",
  lat: -22.9,
  lon: -47.06,
  gap: 10,
  lastAt: AT,
  h1: 0,
  h6: 2.4,
  h24: 13,
  ...rest,
});
const river = (rest: Partial<LevelStation> = {}): LevelStation => ({
  id: "r",
  name: "Rio Atibaia",
  owner: "SAISP",
  city: "Campinas",
  lat: -22.9,
  lon: -47.06,
  gap: 10,
  lastAt: AT,
  trend: "rising",
  changeCm: 68,
  ...rest,
});
const storm: Warning = {
  id: "inmet:1",
  source: "inmet",
  event: "Tempestade",
  severity: 1,
  severityLabel: "Perigo Potencial",
  cities: ["3509502"],
  startsAt: AT,
  endsAt: "2026-12-24T02:59:00.000Z",
  firstSeenAt: AT,
  risks: [],
};
const ok = { lastSuccessAt: AT, failing: false };
const read = { inmet: ok, cemaden: ok, statewide: true, items: [] };

const page = (
  name: string,
  rest: Partial<CityResponse> = {},
  error: Error | null = null,
) =>
  html(
    name,
    {
      generatedAt: AT,
      snapshotAt: AT,
      sources: [{ id: "rain", ...ok }],
      stations: [station()],
      nearest: [],
      levels: { status: ok, stations: [] },
      warnings: read,
      ...rest,
    },
    error,
  );

// Links need a router, and a router outside the browser needs a history.
const router = getRouter();
router.update({ ...router.options, history: createMemoryHistory() });

function html(
  name: string,
  data: CityResponse | undefined,
  error: Error | null,
) {
  return renderToStaticMarkup(
    <MantineProvider>
      <RouterContextProvider router={router}>
        <CityPage
          city={cityNamed(name) as City}
          data={data}
          error={error}
          retrying={false}
          onRetry={() => {}}
          nowMs={NOW}
        />
      </RouterContextProvider>
    </MantineProvider>,
  );
}
const textOf = (markup: string) => markup.replace(/<[^>]+>/g, "|");

describe("CityPage", () => {
  it("names the city and its region", () => {
    const text = textOf(page("Campinas"));
    expect(text).toContain("|Chuva em Campinas|");
    expect(text).toContain("|Região de Campinas|");
    expect(textOf(page("Osasco"))).toContain("|Grande São Paulo|");
  });

  describe("rain", () => {
    it("shows a dry station as 0 mm", () => {
      const text = textOf(page("Campinas"));
      for (const value of ["|0 mm|", "|2,4 mm|", "|13 mm|"])
        expect(text).toContain(value);
      expect(text).not.toContain("Sem dados");
    });

    it("shows a silent window as no data", () => {
      const text = textOf(
        page("Campinas", { stations: [station({ h1: null })] }),
      );
      expect(text).toContain("Sem dados");
      expect(text).not.toContain("|0 mm|");
      expect(text).not.toContain("Sem chuva");
    });

    it("prints each reading's time beside its age", () => {
      const text = textOf(page("Campinas"));
      expect(text).toContain("há 5 min (22 de dez., 18:00)");
    });

    it("puts the wettest first and the silent last", () => {
      const text = textOf(
        page("Campinas", {
          stations: [
            station({ id: "a", name: "Calada", h24: null }),
            station({ id: "b", name: "Seca", h24: 0 }),
            station({ id: "c", name: "Molhada", h24: 30 }),
          ],
        }),
      );
      const order = ["Molhada", "Seca", "Calada"].map((n) => text.indexOf(n));
      expect(order).toEqual([...order].sort((a, b) => a - b));
      expect(order[0]).toBeGreaterThan(0);
    });

    it("has only a 24-hour total for a station that reports once a day", () => {
      const text = textOf(
        page("Campinas", {
          stations: [station({ gap: 1440, h1: null, h6: null })],
        }),
      );
      expect(text).toContain("uma leitura por dia");
      expect(text).toContain("|13 mm|");
      expect(text).not.toContain("Sem dados");
      expect(text).not.toContain("|0 mm|");
    });

    it("tells stations of the same name apart by their owner", () => {
      const text = textOf(
        page("Campinas", {
          stations: [
            station({ id: "a", name: "Barão Geraldo", owner: "CEMADEN" }),
            station({ id: "b", name: "Barão Geraldo", owner: "IAC" }),
            station({ id: "c", owner: "IAC" }),
            station({ id: "186", name: "Centro", owner: "CEMADEN" }),
            station({ id: "1287", name: "Centro", owner: "CEMADEN" }),
          ],
        }),
      );
      for (const name of [
        "|Barão Geraldo (CEMADEN)|",
        "|Barão Geraldo (IAC)|",
        "|Taquaral|",
        // The same owner too: only their numbers differ.
        "|Centro (CEMADEN 186)|",
        "|Centro (CEMADEN 1287)|",
      ])
        expect(text).toContain(name);
    });

    const near = (rest: Partial<Station>, km: number) => ({
      station: station({ city: "Lucélia", ...rest }),
      km,
    });

    it("shows the nearest stations, as other cities', without one", () => {
      const text = textOf(
        page("Adamantina", {
          stations: [],
          nearest: [
            near({ id: "a", name: "Centro" }, 12.3),
            near({ id: "b", name: "Rural", city: "Flórida Paulista" }, 18),
            near({ id: "c", h1: null, h6: null, h24: null }, 31),
          ],
        }),
      );
      for (const words of [
        "Nenhuma estação de chuva em Adamantina. Estas são as mais próximas:",
        "Lucélia · a 12 km",
        "Flórida Paulista · a 18 km",
        "a 31 km",
        "Sem dados",
      ])
        expect(text).toContain(words);
      expect(text).not.toContain("Sem chuva");
    });

    it("promises no nearest stations when there are none", () => {
      const text = textOf(page("Adamantina", { stations: [] }));
      expect(text).toContain("Nenhuma estação de chuva em Adamantina.");
      expect(text).not.toContain("mais próximas");
    });

    it("says beside the rain that it is old", () => {
      const text = textOf(page("Campinas", { snapshotAt: OLD }));
      expect(text).toContain("Chuva desatualizada: última coleta há 2 h.");
    });

    it("says beside the rain that the last refresh failed", () => {
      const text = textOf(page("Campinas", {}, new Error("HTTP 503")));
      expect(text).toContain("A última atualização falhou. Chuva de há 5 min.");
      expect(text).toContain("|13 mm|");
    });

    it("says when nothing was collected yet", () => {
      const text = textOf(page("Campinas", { snapshotAt: null, stations: [] }));
      expect(text).toContain("Os dados ainda não foram coletados.");
      expect(text).not.toContain("Sem chuva");
      expect(text).not.toContain("Nenhuma estação de chuva");
    });
  });

  describe("warnings", () => {
    it("says there is none only when both sources were read", () => {
      expect(textOf(page("Campinas"))).toContain(NO_WARNING);
      for (const [warnings, problem] of [
        [
          { ...read, inmet: { ...ok, failing: true } },
          "Não foi possível consultar o INMET agora.",
        ],
        [
          { ...read, cemaden: { ...ok, lastSuccessAt: OLD } },
          "Não foi possível consultar o Cemaden agora.",
        ],
        [
          { ...read, statewide: undefined },
          "Os avisos de fora da Grande São Paulo ainda não foram consultados.",
        ],
        [undefined, "Não foi possível consultar os avisos oficiais agora."],
      ] as const) {
        const text = textOf(
          page("Campinas", {
            warnings: warnings && { ...warnings, items: [] },
          }),
        );
        expect(text).toContain(problem);
        expect(text).not.toContain("Nenhum aviso");
      }
    });

    it("shows one in force, in words and without a button", () => {
      const markup = page("Campinas", {
        warnings: { ...read, items: [storm] },
      });
      for (const words of ["Perigo Potencial", "Tempestade", "INMET"])
        expect(markup).toContain(words);
      expect(markup).not.toContain("<button");
      // The page is about the city: its name under each one says nothing.
      expect(textOf(markup)).not.toContain("|Campinas|");
      expect(markup).not.toContain("Nenhum aviso");
    });

    it("keeps one still to come apart from those in force", () => {
      const later = { ...storm, startsAt: "2026-12-23T12:00:00.000Z" };
      const text = textOf(
        page("Campinas", { warnings: { ...read, items: [later] } }),
      );
      expect(text).toContain(NO_WARNING);
      expect(text).toContain("Próximos avisos");
      expect(text).toContain("Tempestade");
    });

    it("drops one that ended", () => {
      const ended = { ...storm, endsAt: AT };
      const text = textOf(
        page("Campinas", { warnings: { ...read, items: [ended] } }),
      );
      expect(text).toContain(NO_WARNING);
      expect(text).not.toContain("Tempestade");
    });
  });

  describe("rivers", () => {
    const NONE = "Nenhuma estação de nível de rio em Campinas.";

    it("says when the city has no station", () => {
      const text = textOf(page("Campinas"));
      expect(text).toContain(NONE);
      expect(text).not.toContain(NO_RISK_JUDGEMENT);
    });

    it("gives the trend, and says that it isn't a risk", () => {
      const text = textOf(
        page("Campinas", { levels: { status: ok, stations: [river()] } }),
      );
      expect(text).toContain("Rio Atibaia");
      expect(text).toContain(
        "Subindo (+68 cm em relação às 2 horas anteriores)",
      );
      expect(text).toContain(NO_RISK_JUDGEMENT);
      expect(text).not.toContain(NONE);
    });

    it("puts the rising ones first, then goes by name", () => {
      const text = textOf(
        page("Campinas", {
          levels: {
            status: ok,
            stations: [
              river({ id: "a", name: "Rio D", trend: "steady" }),
              river({ id: "b", name: "Rio C", trend: null }),
              river({ id: "c", name: "Rio B" }),
              river({ id: "d", name: "Rio A" }),
            ],
          },
        }),
      );
      expect(text.match(/Rio [A-D]/g)).toEqual([
        "Rio A",
        "Rio B",
        "Rio C",
        "Rio D",
      ]);
    });

    it("says why the levels may be wrong, or are unknown", () => {
      const old = { ...ok, lastSuccessAt: OLD };
      expect(
        textOf(
          page("Campinas", { levels: { status: old, stations: [river()] } }),
        ),
      ).toContain("Níveis desatualizados: última consulta há 2 h.");
      for (const levels of [
        undefined,
        { status: { lastSuccessAt: null, failing: true }, stations: [] },
      ]) {
        const text = textOf(page("Campinas", { levels }));
        expect(text).toContain("Não foi possível consultar os níveis agora.");
        expect(text).not.toContain(NONE);
      }
    });
  });

  describe("the month", () => {
    const TITLE = "Chuva do mês";
    const total = (rest: Partial<RainMonth["stations"][number]> = {}) => ({
      id: "1",
      mm: 96,
      days: 21,
      usual: 240,
      rough: false,
      suspect: false,
      ...rest,
    });
    const december = (...stations: RainMonth["stations"]): RainMonth => ({
      month: "2026-12",
      until: "2026-12-21",
      elapsed: 21,
      length: 31,
      stations,
    });

    it("has no section without a stored month", () => {
      const text = textOf(page("Campinas"));
      expect(text).not.toContain(TITLE);
      expect(text).not.toContain("Usual");
    });

    it("shows this month and the last one, and what the usual is", () => {
      const november: RainMonth = {
        month: "2026-11",
        until: "2026-11-30",
        elapsed: 30,
        length: 30,
        stations: [total({ mm: 300, days: 30, usual: 150 })],
      };
      const text = textOf(
        page("Campinas", { months: [december(total()), november] }),
      );
      const section = text.slice(text.indexOf(TITLE));
      const parts = [
        "|Taquaral|",
        "|Dezembro até ontem: 96 mm, com dados de 21 de 21 dias. Usual para o mês inteiro: 240 mm.|",
        "|Novembro: 300 mm, com dados de 30 de 30 dias. Usual para o mês: 150 mm. Acima do usual.|",
        `|${USUAL_NOTE}|`,
      ].map((words) => section.indexOf(words));
      expect(parts).not.toContain(-1);
      expect(parts).toEqual([...parts].sort((a, b) => a - b));
    });

    it("names the stations as the table does, and those without data too", () => {
      const text = textOf(
        page("Campinas", {
          stations: [
            station({ id: "1", owner: "CEMADEN" }),
            station({ id: "2", owner: "IAC", h24: 1 }),
          ],
          months: [december(total())],
        }),
      );
      const section = text.slice(text.indexOf(TITLE));
      expect(section).toContain("|Taquaral (CEMADEN)|");
      expect(section).toContain("|Taquaral (IAC)|");
      expect(section).toContain("|Dezembro até ontem: sem dados.|");
      expect(section.indexOf("CEMADEN")).toBeLessThan(section.indexOf("IAC"));
    });

    describe("with few days", () => {
      const LINE = "|Dezembro até ontem: há dados de no máximo 1 de 21 dias.|";
      const november = (...stations: RainMonth["stations"]): RainMonth => ({
        month: "2026-11",
        until: "2026-11-30",
        elapsed: 30,
        length: 30,
        stations,
      });
      const three = ["1", "2", "3"].map((id) =>
        station({ id, name: `Posto ${id}` }),
      );
      const section = (rest: Partial<CityResponse>, city = "Campinas") => {
        const text = textOf(page(city, { stations: three, ...rest }));
        return text.slice(text.indexOf(TITLE));
      };
      const few = (rest = {}) => total({ mm: 0, days: 1, ...rest });

      it("says it once for all the stations, without any total", () => {
        const text = section({
          months: [december(few(), few({ id: "2" }))],
        });
        expect(text.split(LINE)).toHaveLength(2);
        for (const words of ["Posto", "só há dados", "0 mm", USUAL_NOTE])
          expect(text).not.toContain(words);
      });

      it("keeps a station that already passed the usual", () => {
        const text = section({
          months: [december(few(), few({ id: "2", mm: 400 }))],
        });
        expect(text).toContain(LINE);
        expect(text).toContain("|Posto 2|");
        expect(text).toContain(
          "|Dezembro até ontem: 400 mm, com dados de 1 de 21 dias. Usual para o mês inteiro: 240 mm. Já choveu mais que o usual do mês inteiro.|",
        );
        expect(text).toContain(USUAL_NOTE);
        expect(text).not.toContain("Posto 1");
        expect(text).not.toContain("Posto 3");
      });

      it("still lists every station for the last month", () => {
        const text = section({
          months: [
            december(few()),
            november(total({ days: 30 }), total({ id: "2", days: 6 })),
          ],
        });
        expect(text).toContain(LINE);
        for (const words of [
          "|Posto 1||Novembro: 96 mm, com dados de 30 de 30 dias.",
          "|Posto 2||Novembro: só há dados de 6 de 30 dias.|",
          "|Posto 3||Novembro: sem dados.|",
        ])
          expect(text).toContain(words);
        expect(text.match(/Dezembro/g)).toHaveLength(1);
      });

      it("counts each station's days when one has enough of them", () => {
        const text = section({
          months: [december(total(), few({ id: "2" }))],
        });
        expect(text).not.toContain(LINE);
        expect(text).toContain(
          "|Dezembro até ontem: só há dados de 1 de 21 dias.|",
        );
        expect(text).toContain("|Posto 3||Dezembro até ontem: sem dados.|");
      });

      it("announces no nearest stations when it lists none", () => {
        const rest = {
          stations: [],
          nearest: [{ station: station({ city: "Lucélia" }), km: 12.3 }],
        };
        const line = section(
          { ...rest, months: [december(few())] },
          "Adamantina",
        );
        expect(line).toContain("|Nenhuma estação de chuva em Adamantina.|");
        expect(line).toContain(LINE);
        expect(line).not.toContain("mais próximas");
        const listed = section(
          { ...rest, months: [december(total())] },
          "Adamantina",
        );
        expect(listed).toContain("Estas são as mais próximas:");
      });
    });

    it("says where the nearest stations are when the city has none", () => {
      const text = textOf(
        page("Adamantina", {
          stations: [],
          nearest: [{ station: station({ city: "Lucélia" }), km: 12.3 }],
          months: [december(total())],
        }),
      );
      const section = text.slice(text.indexOf(TITLE));
      expect(section).toContain("Lucélia · a 12 km");
      expect(section).toContain("Dezembro até ontem: 96 mm");
      expect(section).toContain("Nenhuma estação de chuva em Adamantina.");
    });
  });

  describe("long lists", () => {
    const many = (count: number) =>
      Array.from({ length: count }, (_, i) =>
        station({ id: `s${i}`, name: `Posto ${i}.`, h24: 200 - i }),
      );
    const rivers = (count: number) =>
      Array.from({ length: count }, (_, i) =>
        river({
          id: `r${i}`,
          name: `Rio ${String(i).padStart(2, "0")}.`,
          trend: "steady",
        }),
      );
    const show = (count: number) =>
      page("São Paulo", {
        stations: many(count),
        levels: { status: ok, stations: rivers(count) },
        months: [
          {
            month: "2026-12",
            until: "2026-12-21",
            elapsed: 21,
            length: 31,
            stations: [
              {
                id: "s0",
                mm: 96,
                days: 21,
                usual: 240,
                rough: false,
                suspect: false,
              },
            ],
          },
        ],
      });

    it("shows up to 12 whole", () => {
      expect(show(12)).not.toContain("<details");
    });

    it("folds what comes after the first 10, closed but in the page", () => {
      const markup = show(13);
      const folds = markup.match(/<details.*?<\/details>/gs) ?? [];
      expect(folds).toHaveLength(3);
      for (const [i, prefix] of ["Posto ", "Rio ", "Posto "].entries()) {
        const fold = folds[i]!;
        expect(fold).toStartWith("<details>");
        // The month has only the first one.
        expect(textOf(fold)).toContain(
          `|Mostrar as outras 3 estações${i === 2 ? " (3 sem dados)" : ""}|`,
        );
        expect([...(textOf(fold).match(/(Posto|Rio) \d+/g) ?? [])]).toEqual(
          [10, 11, 12].map((n) => prefix + n),
        );
      }
      expect(textOf(markup).match(/Posto \d+/g)).toHaveLength(26);
      expect(textOf(markup).match(/Rio \d+/g)).toHaveLength(13);
    });

    /** Each fold's own text: its summary, then what it hides. */
    const foldsOf = (markup: string) =>
      (markup.match(/<details.*?<\/details>/gs) ?? []).map(textOf);

    it("says how many of the folded stations have no data", () => {
      const silent = (id: string) =>
        station({ id, name: id, h1: null, h6: null, h24: null });
      const stations = [
        ...many(11),
        silent("Calada A"),
        silent("Calada B"),
        // Its 24 hours are hidden, but it isn't silent.
        station({ id: "x", name: "Pico", h24: null }),
      ];
      const [rain, month] = foldsOf(
        page("São Paulo", {
          stations,
          months: [
            {
              month: "2026-12",
              until: "2026-12-21",
              elapsed: 21,
              length: 31,
              stations: ["s0", "x"].map((id) => ({
                id,
                mm: 96,
                days: 21,
                usual: 240,
                rough: false,
                suspect: false,
              })),
            },
          ],
        }),
      );
      expect(rain).toContain("|Mostrar as outras 4 estações (2 sem dados)|");
      expect(month).toContain("|Mostrar as outras 4 estações (3 sem dados)|");
    });

    it("never folds a rising river away", () => {
      const list = (rising: number, others: number) =>
        page("São Paulo", {
          levels: {
            status: ok,
            stations: Array.from({ length: rising + others }, (_, i) =>
              river({
                id: `r${i}`,
                name: `Rio ${String(i).padStart(2, "0")}.`,
                // The rising ones last by name.
                trend: i < others ? "steady" : "rising",
              }),
            ),
          },
        });
      const [fold] = foldsOf(list(14, 5));
      expect(fold).toContain("|Mostrar as outras 5 estações|");
      expect(fold).not.toContain("Subindo");
      expect(foldsOf(list(3, 12))[0]).toContain("as outras 5 estações|");
      expect(foldsOf(list(20, 0))).toEqual([]);
      expect(foldsOf(list(14, 2))).toEqual([]);
    });

    it("gives both tables their headers", () => {
      const tables = show(13).match(/<table.*?<\/table>/gs) ?? [];
      expect(tables).toHaveLength(2);
      for (const table of tables)
        expect(table.match(/<th[^>]*scope="col"/g)).toHaveLength(4);
    });
  });

  it("leads to the floods in São Paulo, and only there", () => {
    const capital = page("São Paulo");
    expect(capital).toContain('href="/floods"');
    expect(textOf(capital)).toContain(
      "|Ver os alagamentos de hoje e dos outros dias|",
    );
    // Without a list, it must not look like there are none.
    expect(capital).toContain("Esta página não lista as ruas alagadas.");
    expect(capital).toContain(COVERAGE);
    expect(capital).not.toContain(FLOODS_UNKNOWN);
    for (const name of ["Osasco", "Campinas"]) {
      const other = page(name);
      expect(other).toContain(FLOODS_UNKNOWN);
      expect(other.match(/Alagamentos/g)).toHaveLength(1);
      expect(other).not.toContain('href="/floods"');
    }
  });

  it("offers to try again without data, and says nothing of rain", () => {
    const text = textOf(html("Campinas", undefined, new Error("HTTP 503")));
    expect(text).toContain("Chuva em Campinas");
    expect(text).toContain("Não foi possível carregar os dados.");
    expect(text).toContain("Tentar de novo");
    for (const words of ["Nenhum", "Sem chuva", "mm"])
      expect(text).not.toContain(words);
  });
});
