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
import { renderToStaticMarkup } from "react-dom/server";
import { floodDayQuery } from "~/features/floods/use-flood-history";
import { getRouter } from "./router";
import { Route as AboutRoute } from "./routes/about";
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
    ])
      expect(html).toContain(`href="${url}"`);
    expect(text).toContain("limites das subprefeituras");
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
