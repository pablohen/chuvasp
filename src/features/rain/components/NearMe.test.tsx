import { describe, expect, it } from "bun:test";
import { MantineProvider } from "@mantine/core";
import type React from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  COVERAGE,
  floodsProblem,
  floodsProblemSpoken,
} from "~/features/floods/text";
import type { NearMeResult } from "../near-me";
import type { Flood, Station } from "../schemas";
import { rainNote } from "../view";
import type { RainWindow } from "../windows";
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
  near: Partial<Ok> | null,
  floodTexts: React.ComponentProps<typeof NearMe>["floodTexts"],
  {
    w = 1,
    note = null,
  }: { w?: RainWindow; note?: ReturnType<typeof rainNote> } = {},
) =>
  renderToStaticMarkup(
    <MantineProvider>
      <NearMe
        cancel={0}
        result={
          near && {
            kind: "ok",
            at: station,
            stations: [{ station, km: 1 }],
            floods: [],
            more: { active: 0, unknown: 0 },
            unplaced: 0,
            cities: ["3518800"],
            scope: "grande-sao-paulo",
            far: false,
            ...near,
          }
        }
        onPosition={() => {}}
        onClose={() => {}}
        window={w}
        rainNote={note}
        above={<i>ACIMA</i>}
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
      { problem: null, spoken: null, none: null },
    );
    expect(html).toContain("a 12,0 km");
    expect(count(html)).toBe(2);
    expect(html.indexOf("Alagamentos mais próximos")).toBeLessThan(
      html.lastIndexOf(COVERAGE),
    );
  });

  it("says so too when no flood is listed", () => {
    const none = "Nenhum alagamento registrado pelo CGE hoje.";
    const html = render({}, { problem: null, spoken: null, none });
    // Shown, and in the summary for screen readers.
    expect(html.split(none).length - 1).toBe(2);
    expect(count(html)).toBe(2);
    expect(html).not.toContain("Fora desta lista");
  });

  it("claims nothing about floods while CGE can't be read", () => {
    const problem = "Não foi possível consultar o CGE agora.";
    const html = render({}, { problem, spoken: problem, none: null });
    expect(html).toContain(problem);
    expect(html).not.toContain("Nenhum alagamento");
    expect(count(html)).toBe(2);
  });

  it("keeps the changing age out of what a screen reader repeats", () => {
    const status = { lastSuccessAt: "2026-12-22T20:00:00.000Z", failing: true };
    const at = Date.parse("2026-12-22T21:00:00Z");
    const html = render(
      { floods: [{ flood, km: 12 }] },
      {
        problem: floodsProblem(status, at),
        spoken: floodsProblemSpoken(status, at),
        none: null,
      },
    );
    const live = html.slice(
      html.indexOf('aria-live="polite"'),
      html.indexOf("<h2"),
    );
    expect(live).toContain("Alagamentos desatualizados.");
    expect(live).not.toContain("há ");
    expect(html).toContain("última consulta há 1 h");
  });

  it("says how many floods it leaves out, also to screen readers", () => {
    const texts = { problem: null, spoken: null, none: null };
    const html = render(
      {
        floods: [{ flood, km: 1 }],
        more: { active: 10, unknown: 2 },
        unplaced: 2,
      },
      texts,
    );
    for (const text of [
      "E mais 10 ativos e 2 sem horário de fim, mais distantes.",
      "2 alagamentos sem local no mapa",
    ])
      expect(html.split(text)).toHaveLength(3);
    expect(render({ floods: [{ flood, km: 1 }] }, texts)).not.toContain(
      "E mais",
    );
  });

  it("tells screen readers when the first flood may be over", () => {
    const texts = { problem: null, spoken: null, none: null };
    const spoken = (f: Flood) =>
      render({ floods: [{ flood: f, km: 1 }] }, texts);
    expect(spoken(flood)).toContain(
      "Alagamento mais próximo: R TESTE, a 1,0 km, ativo.",
    );
    expect(spoken({ ...flood, open: false })).toContain(
      "Alagamento mais próximo: R TESTE, a 1,0 km, sem horário de fim.",
    );
  });

  it("shows the 2 nearest of each and folds the rest", () => {
    const floods = ["A", "B", "C", "D"].map((id, i) => ({
      flood: { ...flood, id, street: `R ${id}` },
      km: i + 1,
    }));
    const stations = ["1", "2", "3"].map((id, i) => ({
      station: { ...station, id, name: `Posto ${id}` },
      km: i + 1,
    }));
    const problem = "Alagamentos desatualizados: última consulta há 40 min.";
    const html = render(
      { floods, stations, unplaced: 2 },
      { problem, spoken: "Alagamentos desatualizados.", none: null },
    );
    // Without the folds: what is in view before anything is opened.
    const open = html.replace(/<details.*?<\/details>/g, "");
    for (const text of ["R A<", "R B<", "Posto 1<", "Posto 2<"])
      expect(open).toContain(text);
    for (const text of ["R C<", "R D<", "Posto 3<"]) {
      expect(open).not.toContain(text);
      expect(html).toContain(text);
    }
    expect(html).toContain("Mais 2 alagamentos próximos<");
    expect(html).toContain("Mais 1 estação próxima<");
    expect(open.split(COVERAGE)).toHaveLength(3);
    expect(open).toContain(problem);
    expect(open).toContain("2 alagamentos sem local no mapa");
  });

  it("names the window of the rain, with or without floods", () => {
    const texts = { problem: null, spoken: null, none: null };
    for (const floodTexts of [texts, undefined]) {
      expect(render({}, floodTexts)).toContain(
        "Estações mais próximas · última 1 h<",
      );
      expect(render({}, floodTexts, { w: 24 })).toContain(
        "Estações mais próximas · últimas 24 h<",
      );
    }
  });

  it("says beside the rain that it is old, or that a refresh failed", () => {
    const nowMs = Date.parse("2026-12-22T21:00:00Z");
    const stations = ["1", "2", "3"].map((id) => ({
      station: { ...station, id },
      km: 1,
    }));
    for (const [snapshotAt, failed, text, spoken] of [
      [
        "2026-12-22T19:00:00.000Z",
        false,
        "Chuva desatualizada: última coleta há 2 h.",
        "Chuva desatualizada.",
      ],
      [
        "2026-12-22T20:50:00.000Z",
        true,
        "A última atualização falhou. Chuva de há 10 min.",
        "A última atualização da chuva falhou.",
      ],
    ] as const) {
      const note = rainNote({ snapshotAt, sources: [] }, failed, nowMs);
      const html = render({ stations }, undefined, { note });
      const at = html.indexOf(text);
      expect(at).toBeGreaterThan(html.indexOf("Estações mais próximas ·"));
      expect(at).toBeLessThan(html.indexOf("0 mm"));
      const live = html.slice(html.indexOf("aria-live"), html.indexOf("<h2"));
      expect(live).toContain(spoken);
      expect(live).not.toContain("há ");
    }
  });

  it("can be closed, and keeps what was chosen above the results", () => {
    const texts = { problem: null, spoken: null, none: null };
    const html = render({}, texts);
    expect(html).toContain('aria-label="Fechar os resultados de Perto de mim"');
    expect(html.indexOf("Perto de mim")).toBeLessThan(html.indexOf("ACIMA"));
    expect(html.indexOf("ACIMA")).toBeLessThan(html.indexOf("<h2"));
    const unused = render(null, texts);
    expect(unused).not.toContain("Fechar");
    expect(unused).toContain("ACIMA");
  });

  it("takes only its button's space until it is used", () => {
    const html = render(null, { problem: null, spoken: null, none: null });
    expect(html).toContain("Perto de mim");
    expect(html).not.toContain("<h2");
    expect(html).not.toContain("<ul");
    expect(html).toContain('<div aria-live="polite"></div>');
  });

  it("says when the nearest station is far, also to screen readers", () => {
    const FAR =
      "A estação mais próxima está a 23 km. Onde você está, a chuva pode ser outra.";
    const stations = [{ station, km: 23.2 }];
    const html = render({ stations, far: true }, undefined);
    expect(html.split(FAR)).toHaveLength(3);
    expect(html.lastIndexOf(FAR)).toBeLessThan(html.indexOf("0 mm"));
    expect(render({ stations }, undefined)).not.toContain("pode ser outra");
  });

  it("never suggests that there are no floods outside the capital's region", () => {
    const UNKNOWN =
      "Alagamentos: só há dados da cidade de São Paulo. Aqui, não se sabe.";
    const texts = {
      problem: null,
      spoken: null,
      none: "Nenhum alagamento registrado pelo CGE hoje.",
    };
    const floods = [{ flood, km: 90 }];
    const html = render({ scope: "campinas", floods, unplaced: 2 }, texts);
    // Shown, and in the summary for screen readers.
    expect(html.split(UNKNOWN)).toHaveLength(3);
    for (const text of ["Nenhum alagamento", "R TESTE", "sem local", COVERAGE])
      expect(html).not.toContain(text);
  });

  it("leaves floods out for a response from before them", () => {
    const html = render({}, undefined);
    expect(html).not.toContain("lagamento");
    expect(count(html)).toBe(0);
  });
});
