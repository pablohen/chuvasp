import { describe, expect, it } from "bun:test";
import { floodsUrl, parseFloods } from "./parse";

const read = (name: string) =>
  Bun.file(new URL(`./fixtures/${name}.html`, import.meta.url)).text();

const DAY = "2026-12-16";
const heavy = await read(DAY);
const dry = await read("dry");
const parseHeavy = () => parseFloods(heavy, DAY);
/** The heavy page with the first `from` changed. */
function changed(from: string | RegExp, to: string) {
  const html = heavy.replace(from, to);
  expect(html).not.toBe(heavy);
  return () => parseFloods(html, DAY);
}
const ENTRY = /<div class="ponto-de-alagamento">.*?<\/div>/s;

describe("floodsUrl", () => {
  it("asks for the day in Brazilian order", () => {
    expect(floodsUrl(DAY)).toBe(
      "https://www.cgesp.org/v3/alagamentos.jsp?dataBusca=16/12/2026",
    );
  });
});

describe("parseFloods", () => {
  it("reads every flood of a heavy day, each with its own id", () => {
    const floods = parseHeavy();
    expect(floods).toHaveLength(103);
    expect(new Set(floods.map((f) => f.id)).size).toBe(103);
    expect(floods.filter((f) => f.open)).toHaveLength(17);
    expect(floods.filter((f) => f.passable)).toHaveLength(30);
    expect(floods[0]).toEqual({
      id: "2026-12-16|AV NSRA DO O|CENTRO/BAIRRO|AV ANTONIO MUNHOZ BONILHA|10:21",
      day: DAY,
      zone: "Zona Norte",
      district: "Casa Verde",
      street: "AV NSRA DO O",
      direction: "CENTRO/BAIRRO",
      reference: "AV ANTONIO MUNHOZ BONILHA",
      startsAt: new Date("2026-12-16T13:21:00Z"),
      endsAt: new Date("2026-12-16T15:01:00Z"),
      open: false,
      passable: true,
    });
  });

  it("ends a flood that crosses midnight on the next day", () => {
    const flood = parseHeavy().find((f) => f.id.endsWith("|18:01"));
    expect(flood?.startsAt).toEqual(new Date("2026-12-16T21:01:00Z"));
    expect(flood?.endsAt).toEqual(new Date("2026-12-17T03:44:00Z"));
    const [first] = changed("De 10:21 a 12:01", "De 20:59 a 00:44")();
    expect(first?.endsAt).toEqual(new Date("2026-12-17T03:44:00Z"));
  });

  it("has no end while CGE gives none", () => {
    const flood = parseHeavy().find((f) => f.street === "RUA VITÓRIA");
    expect(flood?.startsAt).toEqual(new Date("2026-12-16T12:00:00Z"));
    expect(flood?.endsAt).toBeNull();
    expect(flood?.open).toBe(true);
  });

  it("reads a direction or reference not informed as null", () => {
    const floods = parseHeavy();
    expect(floods[1]?.direction).toBeNull();
    expect(floods[1]?.reference).toBe("R SAMARITA");
    expect(floods[1]?.id).toBe(
      "2026-12-16|AV ORDEM E PROGRESSO||R SAMARITA|16:13",
    );
    expect(floods.filter((f) => f.reference === null).length).toBeGreaterThan(
      0,
    );
    const [first] = changed(
      "Referência: AV ANTONIO MUNHOZ BONILHA",
      "Referência: NAO INFORMADO",
    )();
    expect(first?.reference).toBeNull();
  });

  it("decodes entities", () => {
    const [first] = changed("Casa Verde", "M&#039;Boi Mirim")();
    expect(first?.district).toBe("M'Boi Mirim");
    expect(changed("Casa Verde", "Casa&nbsp;Verde")).toThrow("CGE");
  });

  it("numbers a repeated entry", () => {
    const entry = heavy.match(ENTRY)![0];
    const html = heavy
      .replace(entry, entry + entry)
      .replace("5 pts.", "6 pts.")
      .replace("Transitáveis = 30 pts", "Transitáveis = 31 pts");
    const [first, second] = parseFloods(html, DAY);
    expect(second?.id).toBe(`${first?.id}#2`);
  });

  it("reads a day without floods as none", () => {
    expect(parseFloods(dry, "2026-07-15")).toEqual([]);
  });

  it("throws on the invalid date page", async () => {
    const page = await read("invalid-date");
    expect(() => parseFloods(page, DAY)).toThrow("CGE");
  });

  it("throws on a page that isn't whole", () => {
    expect(() => parseFloods("", DAY)).toThrow("CGE");
    const half = heavy.slice(0, heavy.length / 2);
    expect(() => parseFloods(half, DAY)).toThrow("CGE");
  });

  it("throws when a district's total doesn't match", () => {
    expect(changed(ENTRY, "")).toThrow("CGE");
    expect(changed('class="total-pts', 'class="total')).toThrow("CGE");
    expect(changed('class="bairro ', 'class="distrito ')).toThrow("CGE");
  });

  it("throws when the page isn't for the day asked", () => {
    const wrong = 'CGE: page for "16/12/2026"';
    expect(() => parseFloods(heavy, "2026-12-15")).toThrow(wrong);
    expect(() => parseFloods(dry, "2026-07-14")).toThrow(
      'CGE: page for "15/07/2026"',
    );
    expect(changed('name="dataBusca"', 'name="data"')).toThrow("CGE: page for");
  });

  it("throws when a whole district is lost", () => {
    const table = /<table class="tb-pontos-de-alagamentos">.*?<\/table>/s;
    const short = "CGE: 98 floods, summary says 103";
    expect(changed(table, "")).toThrow(short);
    const requoted = heavy
      .match(table)![0]
      .replace(/class="([^"]*)"/g, "class='$1'");
    expect(changed(table, requoted)).toThrow(short);
  });

  it("throws without the four summary counts", () => {
    const missing = "CGE: unreadable summary";
    expect(changed("Transitáveis = 30 pts", "Transitáveis: 30")).toThrow(
      missing,
    );
    const page = dry.replace("Transitáveis = 0 pts", "");
    expect(page).not.toBe(dry);
    expect(() => parseFloods(page, "2026-07-15")).toThrow(missing);
  });

  it("throws on what it doesn't recognise, never skipping", () => {
    expect(changed("inativo-transitavel", "inativo-parcial")).toThrow("CGE");
    expect(changed("De 10:21 a 12:01", "De 10h21 a 12:01")).toThrow("CGE");
    expect(changed("De 10:21 a 12:01", "De 10:21 a 12h")).toThrow("CGE");
    expect(changed("De 10:21 a 12:01", "De 25:00 a 12:01")).toThrow("CGE");
    expect(changed("AV NSRA DO O</li>", " </li>")).toThrow("CGE");
    expect(changed("Sentido:", "Mão:")).toThrow("CGE");
  });

  it("gives up at once on a page made to be slow", () => {
    const slow = (html: string) => {
      const started = performance.now();
      expect(() => parseFloods(html, DAY)).toThrow("CGE");
      // It takes milliseconds; reading it all took seconds each.
      expect(performance.now() - started).toBeLessThan(2_000);
    };
    const before = (mark: string, filler: string, count: number) =>
      slow(heavy.replace(mark, () => filler.repeat(count) + mark));
    const gap = '<li class="espaco"></li>';
    before(gap, 'col-local">De ', 40_000);
    before(gap, '">Sentido:', 60_000);
    // With no "<" after them.
    before("col-alagamentos-resumo", 'class="tit-bairros">', 40_000);
    before("col-alagamentos-resumo", 'class="bairro x">', 40_000);
  });

  it("throws on a page with neither floods nor the dry day's text", () => {
    const page = dry.replace("Não há registros", "Erro ao consultar");
    expect(() => parseFloods(page, "2026-07-15")).toThrow("CGE");
  });
});
