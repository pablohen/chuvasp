import { describe, expect, it } from "bun:test";
import { MantineProvider } from "@mantine/core";
import { renderToStaticMarkup } from "react-dom/server";
import type { HistoryResponse } from "~/features/rain/schemas";
import level from "../fixtures/level.json";
import rain from "../fixtures/rain.json";
import { parseHistory } from "../parse";
import { HistoryChart } from "./HistoryChart";

const NOW = new Date("2026-12-23T20:47:12.000Z");
const raw = { rain, level };
const history = (kind: "rain" | "level"): HistoryResponse => ({
  id: "1",
  kind,
  points: parseHistory(raw[kind], kind, NOW),
});
const render = (h: HistoryResponse, daily = false) =>
  renderToStaticMarkup(
    <MantineProvider>
      <HistoryChart history={h} daily={daily} />
    </MantineProvider>,
  );
/** What a person can read, without tags or styles. */
const words = (html: string) =>
  html.replace(/<style[\s\S]*?<\/style>/g, "").replace(/<[^>]+>/g, " ");

describe("HistoryChart", () => {
  it("draws rain with a table of every hour", () => {
    const html = render(history("rain"));
    expect(html).toContain("var(--rain-3)");
    expect(html.match(/<tr/g)).toHaveLength(25);
    expect(words(html)).toContain("37,3 mm");
    expect(words(html)).toContain("1,3 mm até agora");
    expect(html).toContain('tabindex="0"');
  });

  it("shows a level's shape without any figure", () => {
    const html = render(history("level"));
    expect(words(html)).toContain("Variação do nível em 24 h");
    expect(html).toContain("--level-line");
    expect(words(html)).not.toMatch(/\d\s*(cm|mm|m)\b/);
    // Every number left is an hour.
    expect(words(html).replace(/\d+ ?h/g, "")).not.toMatch(/\d/);
  });

  it("explains the gap mark only when there are gaps", () => {
    const h = history("rain");
    expect(words(render(h))).not.toContain("Sem dados");
    const points = h.points.map((p, i) =>
      i === 5 ? { ...p, value: null } : p,
    );
    const html = render({ ...h, points });
    expect(html.match(/data-gap/g)).toHaveLength(1);
    expect(words(html)).toContain("Sem dados");
  });

  it("says so when there is nothing to draw", () => {
    const h = history("rain");
    const silent = render({
      ...h,
      points: h.points.map((p) => ({ ...p, value: null })),
    });
    expect(words(silent)).toContain("Sem dados nas últimas 24 horas.");
    expect(silent).not.toContain("<svg");

    const daily = render(h, true);
    expect(words(daily)).toContain("Esta estação envia uma leitura por dia.");
    expect(daily).not.toContain("<svg");
  });
});
