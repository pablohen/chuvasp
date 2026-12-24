import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  setSystemTime,
  spyOn,
} from "bun:test";
import { MantineProvider } from "@mantine/core";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  createMemoryHistory,
  RouterContextProvider,
  RouterProvider,
} from "@tanstack/react-router";
import { createServerEntry } from "@tanstack/react-start/server";
import { renderToStaticMarkup } from "react-dom/server";
import { CITIES, citySlug } from "~/features/area/cities";
import { REGIONS } from "~/features/area/regions";
import { CityGroups } from "~/features/city/components/CityIndex";
import { floodDayQuery } from "~/features/floods/use-flood-history";
import { getRouter } from "./router";
import { Route as AboutRoute } from "./routes/about";
import { Route as CityRoute } from "./routes/cities.$slug";
import { Route as CitiesRoute } from "./routes/cities.index";
import { Route as DayRoute } from "./routes/floods.$day";

const routerAt = (path: string) => {
  const router = getRouter();
  router.update({
    ...router.options,
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  return router;
};

describe("/floods/$day", () => {
  // 23:30 on 2026-12-23 in Brasília.
  beforeEach(() => {
    setSystemTime(new Date("2026-12-24T02:30:00Z"));
  });
  afterEach(() => {
    setSystemTime();
  });

  it("opens a day of the history, and no other", async () => {
    for (const [day, found] of [
      ["2026-12-16", true],
      ["2026-12-23", true],
      ["2026-12-24", false],
      ["2024-12-31", false],
      ["2026-13-45", false],
      ["hoje", false],
    ] as const) {
      const router = routerAt(`/floods/${day}`);
      await router.load();
      const html = renderToStaticMarkup(<RouterProvider router={router} />);
      expect([day, html.includes("<h1")]).toEqual([day, true]);
      expect([day, !html.includes("Página não encontrada")]).toEqual([
        day,
        found,
      ]);
    }
  });

  it("shows the not-found page when the API doesn't have the day", async () => {
    const router = routerAt("/floods/2026-12-23");
    await router.load();
    const client = new QueryClient({
      defaultOptions: { queries: { retryOnMount: false } },
    });
    const fetched = spyOn(globalThis, "fetch").mockImplementation(
      (async () =>
        new Response(null, { status: 404 })) as unknown as typeof fetch,
    );
    try {
      await client.prefetchQuery(floodDayQuery("2026-12-23", Date.now()));
    } finally {
      fetched.mockRestore();
    }
    const DayPage = DayRoute.options.component!;
    const html = renderToStaticMarkup(
      <QueryClientProvider client={client}>
        <MantineProvider>
          <RouterContextProvider router={router}>
            <DayPage />
          </RouterContextProvider>
        </MantineProvider>
      </QueryClientProvider>,
    );
    client.clear();
    expect(html).toContain("Página não encontrada</h1>");
  });

  it("leaves tomorrow to the API in the browser, whose clock may be slow", () => {
    const enter = (day: string) =>
      (
        DayRoute.options.beforeLoad as unknown as (ctx: {
          params: { day: string };
        }) => void
      )({ params: { day } });
    expect(() => enter("2026-12-24")).toThrow();
    const scope = globalThis as { window?: unknown };
    scope.window = {};
    try {
      expect(() => enter("2026-12-24")).not.toThrow();
      expect(() => enter("2026-12-25")).toThrow();
      expect(() => enter("2026-13-45")).toThrow();
    } finally {
      delete scope.window;
    }
  });
});

describe("/cities", () => {
  const load = async () => {
    const router = routerAt("/cities");
    await router.load();
    return renderToStaticMarkup(<RouterProvider router={router} />);
  };

  it("links every city, under its region, from A to Z", async () => {
    const html = await load();
    const sections = html.split(/<h2[^>]*>/).slice(1);
    expect(sections.map((s) => s.slice(0, s.indexOf("</h2>")))).toEqual(
      REGIONS.map((r) => r.name),
    );
    for (const [i, { slug }] of REGIONS.entries()) {
      const links = [...sections[i]!.matchAll(/href="\/cities\/([^"]+)"/g)];
      expect(links.map((m) => m[1])).toEqual(
        [...CITIES.values()]
          .filter((c) => c.region === slug)
          .map((c) => c.name)
          .toSorted((a, b) => a.localeCompare(b, "pt-BR"))
          .map(citySlug),
      );
    }
    expect(html.match(/href="\/cities\/[^"]+"/g)).toHaveLength(645);
  });

  it("has a search box, and shows every city until it is used", async () => {
    const html = await load();
    expect(html).toMatch(/<input[^>]*aria-label="Buscar cidade"/);
    expect(html).not.toContain("Nenhuma cidade");
  });

  it("keeps only the cities that match, under their regions", async () => {
    const router = routerAt("/cities");
    await router.load();
    const html = (query: string) =>
      renderToStaticMarkup(
        <MantineProvider>
          <RouterContextProvider router={router}>
            <CityGroups query={query} />
          </RouterContextProvider>
        </MantineProvider>,
      );
    const found = html("sao jose do rio");
    expect(
      [...found.matchAll(/href="\/cities\/([^"]+)"/g)].map((m) => m[1]).sort(),
    ).toEqual(["sao-jose-do-rio-pardo", "sao-jose-do-rio-preto"]);
    expect(found.match(/<h2/g)).toHaveLength(2);
    expect(html("xyz")).toContain("Nenhuma cidade encontrada para");
    expect(html("xyz")).not.toContain("<h2");
  });

  it("is kept by the CDN for a day, and asked for again by browsers", () => {
    const headers = CitiesRoute.options.headers as unknown as () => object;
    expect(headers()).toEqual({
      "Cache-Control": "public, max-age=0, s-maxage=86400",
    });
  });

  it("has its title and canonical link, and the footer leads to it", async () => {
    const html = await load();
    expect(html).toContain("<title>Chuva por município · ChuvaSP</title>");
    expect(html).toContain(
      '<link rel="canonical" href="https://chuvasp-five.vercel.app/cities"/>',
    );
    expect(html).toMatch(
      /<a[^>]*href="\/cities"[^>]*>Chuva por município<\/a>/,
    );
  });
});

describe("every page", () => {
  it("has the cities, the floods and the about page in its menu", async () => {
    for (const path of ["/", "/cities", "/floods", "/about"]) {
      const router = routerAt(path);
      await router.load();
      const html = renderToStaticMarkup(<RouterProvider router={router} />);
      const nav = html.match(/<nav[^>]*aria-label="Páginas".*?<\/nav>/s)?.[0];
      expect([
        path,
        [...(nav ?? "").matchAll(/href="([^"]+)"[^>]*>([^<]+)</g)].map((m) => [
          m[1],
          m[2],
        ]),
      ]).toEqual([
        path,
        [
          ["/cities", "Cidades"],
          ["/floods", "Alagamentos"],
          ["/about", "Sobre"],
        ],
      ]);
    }
  });

  /** What the route itself puts in the head, for an address with a query. */
  const heads = async (path: string) => {
    const router = routerAt(path);
    await router.load();
    return router.state.matches.at(-1);
  };

  it("names its address for search engines, without a query", async () => {
    for (const [path, address] of [
      ["/?h=6&region=campinas", "/"],
      ["/floods?x=1", "/floods"],
      ["/floods/2026-12-16?x=1", "/floods/2026-12-16"],
      ["/about", "/about"],
      ["/cities", "/cities"],
    ] as const) {
      const links = (await heads(path))?.links as { rel: string }[] | undefined;
      expect([path, links?.filter((l) => l.rel === "canonical")]).toEqual([
        path,
        [
          {
            rel: "canonical",
            href: `https://chuvasp-five.vercel.app${address}`,
          },
        ] as never,
      ]);
    }
    expect((await heads("/floods/2024-12-31"))?.links ?? []).toEqual([]);
  });

  it("promises no measurement in a city without a station", () => {
    type Head = (ctx: { params: { slug: string } }) => {
      meta: { name?: string; content?: string }[];
    };
    const describe = (route: { options: { head?: unknown } }, slug = "") =>
      (route.options.head as Head)({ params: { slug } }).meta.find(
        (m) => m.name === "description",
      )?.content ?? "";
    const names = [...CITIES.values()].map((c) => c.name);
    for (const name of names) {
      const text = describe(CityRoute, citySlug(name));
      expect(text).toContain(`estações de ${name} ou nas mais próximas`);
      expect(text.length).toBeLessThanOrEqual(160);
    }
    const all = describe(CitiesRoute);
    expect(all).toContain("ou nas mais próximas");
    expect(all.length).toBeLessThanOrEqual(160);
  });
});

describe("/cities/$slug", () => {
  // Without a database, the page still renders.
  const uri = process.env.MONGODB_URI;
  let log: ReturnType<typeof spyOn>;
  beforeEach(() => {
    log = spyOn(console, "error").mockImplementation(() => {});
    delete process.env.MONGODB_URI;
  });
  afterEach(() => {
    log.mockRestore();
    if (uri !== undefined) process.env.MONGODB_URI = uri;
  });

  /** The loader sets the response's status, so it needs a request. */
  async function open(path: string) {
    const router = routerAt(path);
    await createServerEntry({
      fetch: async () => {
        await router.load();
        return new Response();
      },
    }).fetch(new Request(`http://localhost${path}`));
    return router;
  }

  it("has the city's title and canonical link", async () => {
    const router = await open("/cities/campinas");
    const html = renderToStaticMarkup(<RouterProvider router={router} />);
    expect(html).toMatch(/<h1[^>]*>Chuva em Campinas<\/h1>/);
    expect(html).toContain("Tentar de novo");
    expect(html).toContain("<title>Chuva em Campinas · ChuvaSP</title>");
    expect(html).toContain(
      '<link rel="canonical" href="https://chuvasp-five.vercel.app/cities/campinas"/>',
    );
  });

  it("doesn't find a city that isn't in the state", async () => {
    const router = await open("/cities/nada");
    const html = renderToStaticMarkup(<RouterProvider router={router} />);
    expect(html).toContain("Página não encontrada</h1>");
    expect(html).not.toContain('rel="canonical"');
  });

  const enter = (slug: string) => {
    try {
      (
        CityRoute.options.beforeLoad as unknown as (ctx: {
          params: { slug: string };
        }) => void
      )({ params: { slug } });
    } catch (thrown) {
      return thrown as {
        options?: { statusCode: number; params: { slug: string } };
        isNotFound?: boolean;
      };
    }
  };

  it("redirects for good to the address in small letters", () => {
    for (const [slug, to] of [
      ["Campinas", "campinas"],
      ["São Paulo", "sao-paulo"],
    ] as const)
      expect(enter(slug)?.options).toMatchObject({
        statusCode: 308,
        params: { slug: to },
      });
    expect(enter("campinas")).toBeUndefined();
    expect(enter("nada")?.isNotFound).toBe(true);
  });

  it("is cached for 3 minutes, but never without data", () => {
    const headers = CityRoute.options.headers as unknown as (ctx: {
      loaderData: unknown;
    }) => Record<string, string>;
    expect(headers({ loaderData: {} })["Cache-Control"]).toBe(
      "public, max-age=0, s-maxage=180, stale-while-revalidate=60",
    );
    for (const loaderData of [null, undefined])
      expect(headers({ loaderData })["Cache-Control"]).toBe("no-store");
  });
});

describe("/about", () => {
  const About = AboutRoute.options.component!;
  const html = renderToStaticMarkup(
    <MantineProvider>
      <RouterContextProvider router={routerAt("/about")}>
        <About />
      </RouterContextProvider>
    </MantineProvider>,
  );
  const text = html.replace(/<[^>]+>/g, "").replace(/\s+/g, " ");

  it("says what missing data and river levels mean", () => {
    expect(text).toContain(
      "não enviou medições, ou enviou um total impossível",
    );
    for (const limit of ["200 mm em 1 hora", "400 mm em 6", "700 mm em 24"])
      expect(text).toContain(limit);
    expect(text).toContain("quantos centímetros mudou");
  });

  it("credits the sources as their licences ask", () => {
    for (const url of [
      "https://www.openstreetmap.org/copyright",
      "https://opendatacommons.org/licenses/odbl/1-0/",
      "https://openmaptiles.org/",
      "https://openfreemap.org/",
      "https://creativecommons.org/licenses/by-sa/4.0/deed.pt-br",
      "https://www.chc.ucsb.edu/data/chirps3",
      "https://creativecommons.org/licenses/by/4.0/",
    ])
      expect(html).toContain(`href="${url}"`);
    expect(text).toContain("limites das subprefeituras");
    expect(text).toContain("CHIRPS v3");
    expect(text).toContain("Climate Hazards Center, UC Santa Barbara");
    expect(text).toMatch(/calculou a média .* e a ajustou/);
  });

  it("says how the usual rain is estimated, and where it is weak", () => {
    expect(text).toContain("O usual de cada mês é uma estimativa");
    expect(text).toContain("em quase todo o litoral e na serra");
    expect(text).not.toMatch(/média histórica|normal climatológica/i);
  });

  it("says that opening a city's page tells the server which", () => {
    expect(text).toContain(
      "a página de uma cidade, o ChuvaSP recebe o nome dela",
    );
  });

  it("says who learns which region is on the map", () => {
    expect(text).toContain("o mapa se aproxima de onde você está");
    expect(text).toContain("O OpenFreeMap não recebe a sua posição exata.");
  });

  it("says when an open flood stops being active, on each page", () => {
    expect(text).toContain("No mapa, depois de 24 horas");
    expect(text).toContain("na página do dia, assim que o dia termina");
  });

  it("isn't an emergency service", () => {
    expect(text).toContain("não é um serviço de emergência");
    expect(text).toContain("199");
  });
});
