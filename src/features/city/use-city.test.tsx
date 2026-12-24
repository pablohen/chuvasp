import {
  afterEach,
  beforeEach,
  describe,
  expect,
  it,
  setSystemTime,
} from "bun:test";
import { MantineProvider } from "@mantine/core";
import {
  focusManager,
  QueryClient,
  QueryClientProvider,
} from "@tanstack/react-query";
import {
  createMemoryHistory,
  RouterContextProvider,
} from "@tanstack/react-router";
import { act } from "react";
import type { Root } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { type City, cityNamed } from "~/features/area/cities";
import { openTestRoot } from "~/lib/test-root";
import { getRouter } from "~/router";
import { CityPage } from "./components/CityPage";
import type { CityResponse } from "./schemas";
import { cityNow, useCity } from "./use-city";

const NOW = Date.parse("2026-12-22T21:05:00.000Z");
const HOUR = 3600_000;
const OLD_NOTE = "Chuva desatualizada: última coleta há 5 h.";
const NO_WARNING = "Nenhum aviso";

/** What the server read at `ms`, with that much rain. */
function readAt(ms: number, mm: number): CityResponse {
  const at = new Date(ms).toISOString();
  const ok = { lastSuccessAt: at, failing: false };
  return {
    generatedAt: at,
    snapshotAt: at,
    sources: [{ id: "rain", ...ok }],
    stations: [
      {
        id: "1",
        name: "Taquaral",
        owner: "Cemaden",
        city: "Campinas",
        lat: -22.9,
        lon: -47.06,
        gap: 10,
        lastAt: at,
        h1: mm,
        h6: mm,
        h24: mm,
      },
    ],
    nearest: [],
    levels: { status: ok, stations: [] },
    warnings: { inmet: ok, cemaden: ok, statewide: true, items: [] },
  };
}

describe("cityNow", () => {
  const at = Date.parse("2026-12-22T21:00:00.000Z");
  const AT = new Date(at).toISOString();

  it("is the moment of the data until the page has mounted", () => {
    expect(cityNow(AT, 0, null)).toBe(at);
  });

  it("counts on from the server's time when the browser's is slow", () => {
    const slow = at - HOUR;
    expect(cityNow(AT, slow, slow + 90_000)).toBe(at + 90_000);
    expect(cityNow(AT, slow, slow - 5_000)).toBe(at);
  });

  it("is the browser's time when that is later", () => {
    expect(cityNow(AT, at + 5 * HOUR, at + 5 * HOUR)).toBe(at + 5 * HOUR);
  });
});

describe("useCity", () => {
  // Links need a router, and a router outside the browser needs a history.
  const router = getRouter();
  router.update({ ...router.options, history: createMemoryHistory() });

  const scope = globalThis as Record<string, unknown>;
  const realFetch = globalThis.fetch;
  let page: EventTarget;
  let root: Root;
  let client: QueryClient;
  /** Every render's result. */
  let results: ReturnType<typeof useCity>[];
  /** Answers the requests, in order. */
  let answers: ((response: Response) => void)[];

  function Probe({ initial }: { initial: CityResponse | null }) {
    results.push(useCity("campinas", initial));
    // Nothing in the DOM, so that React needs none.
    return null;
  }

  beforeEach(() => {
    setSystemTime(new Date(NOW));
    results = [];
    answers = [];
    page = new EventTarget();
    scope.window = Object.assign(page, {
      setInterval,
      clearInterval,
    });
    scope.IS_REACT_ACT_ENVIRONMENT = true;
    globalThis.fetch = (() =>
      new Promise<Response>((resolve) => {
        answers.push(resolve);
      })) as unknown as typeof fetch;
    client = new QueryClient({
      defaultOptions: { queries: { retryDelay: 0 } },
    });
    root = openTestRoot();
  });
  afterEach(async () => {
    await act(async () => root.unmount());
    client.clear();
    globalThis.fetch = realFetch;
    delete scope.window;
    delete scope.IS_REACT_ACT_ENVIRONMENT;
    setSystemTime();
  });

  const mount = (initial: CityResponse | null) =>
    act(async () =>
      root.render(
        <QueryClientProvider client={client}>
          <Probe initial={initial} />
        </QueryClientProvider>,
      ),
    );
  /** Answers the last request, and waits for what follows. */
  const answer = (response: Response) =>
    act(async () => {
      answers.at(-1)?.(response);
      await Bun.sleep(5);
    });
  const last = () => results.at(-1) as (typeof results)[number];
  /** The page's words for a result. */
  const text = (result: (typeof results)[number]) =>
    html(result).replace(/<[^>]+>/g, "|");
  const html = ({ retry, ...result }: (typeof results)[number]) =>
    renderToStaticMarkup(
      <MantineProvider>
        <RouterContextProvider router={router}>
          <CityPage
            city={cityNamed("Campinas") as City}
            onRetry={retry}
            {...result}
          />
        </RouterContextProvider>
      </MantineProvider>,
    );

  it("shows an old page as old right after mount, and asks again", async () => {
    await mount(readAt(NOW - 5 * HOUR, 7));
    // As the server rendered it.
    expect(results[0]?.nowMs).toBe(NOW - 5 * HOUR);
    expect(answers).toHaveLength(1);
    expect(text(last())).toContain(OLD_NOTE);
    expect(text(last())).toContain("|7 mm|");
    expect(text(last())).not.toContain(NO_WARNING);
  });

  it("keeps the old values and the note when that fails", async () => {
    await mount(readAt(NOW - 5 * HOUR, 7));
    await answer(new Response(null, { status: 503 }));
    await answer(new Response(null, { status: 503 }));
    expect(last().error).not.toBeNull();
    expect(text(last())).toContain(OLD_NOTE);
    expect(text(last())).toContain("|7 mm|");
    expect(text(last())).not.toContain(NO_WARNING);
  });

  it("replaces them when it works", async () => {
    await mount(readAt(NOW - 5 * HOUR, 7));
    await answer(Response.json(readAt(NOW, 3)));
    expect(text(last())).toContain("|3 mm|");
    expect(text(last())).not.toContain("|7 mm|");
    expect(text(last())).not.toContain("desatualizada");
    expect(text(last())).toContain(NO_WARNING);
  });

  it("starts without data, and tries again when asked", async () => {
    await mount(null);
    await answer(new Response(null, { status: 503 }));
    await answer(new Response(null, { status: 503 }));
    expect(text(last())).toContain("Não foi possível carregar os dados.");
    expect(last().retrying).toBe(false);
    await act(async () => last().retry());
    expect(last().retrying).toBe(true);
    // The button must stay, for the keyboard's focus.
    expect(text(last())).toContain("Tentar de novo");
    await answer(Response.json(readAt(NOW, 3)));
    expect(text(last())).toContain("|3 mm|");
    expect(text(last())).not.toContain("Tentar de novo");
  });

  const unavailable = () => new Response(null, { status: 503 });
  /** Fails a try and its one repetition. */
  const fail = async () => {
    await answer(unavailable());
    await answer(unavailable());
  };

  it("keeps the button able to hold the focus while it tries", async () => {
    await mount(null);
    await fail();
    await act(async () => last().retry());
    const button = () => /<button[^>]*>/.exec(html(last()))?.[0] ?? "";
    // A disabled button would drop the focus.
    expect(button()).not.toMatch(/ disabled/);
    expect(button()).toContain('aria-disabled="true"');
    expect(button()).toContain('data-loading="true"');
    await fail();
    expect(button()).not.toMatch(/disabled/);
    expect(button()).not.toContain("data-loading");
  });

  it("ignores a second click while it tries", async () => {
    await mount(null);
    await fail();
    const before = answers.length;
    await act(async () => last().retry());
    await act(async () => last().retry());
    expect(answers).toHaveLength(before + 1);
    await fail();
    // Neither click waits for later.
    expect(answers).toHaveLength(before + 2);
    expect(last().retrying).toBe(false);
  });

  it("doesn't show an automatic refresh as a try, even after one", async () => {
    await mount(null);
    await fail();
    await act(async () => last().retry());
    await fail();
    const [before, seen] = [html(last()), results.length];
    await act(async () => void client.refetchQueries());
    expect(client.isFetching()).toBe(1);
    await fail();
    expect(results.slice(seen).some((r) => r.retrying)).toBe(false);
    expect(html(last())).toBe(before);
  });

  it("is up to date when the browser brings the page back", async () => {
    await mount(readAt(NOW, 7));
    await answer(Response.json(readAt(NOW, 7)));
    const asked = answers.length;
    setSystemTime(new Date(NOW + 5 * HOUR));
    await act(async () => {
      page.dispatchEvent(
        Object.assign(new Event("pageshow"), { persisted: true }),
      );
    });
    expect(text(last())).toContain(OLD_NOTE);
    expect(answers).toHaveLength(asked + 1);
  });

  /** Shows the tab again, as the browser tells the page. */
  const comeBack = () =>
    act(async () => {
      scope.document = { visibilityState: "visible" };
      try {
        focusManager.setFocused(false);
        focusManager.setFocused(true);
      } finally {
        delete scope.document;
        focusManager.setFocused(undefined);
      }
    });

  it("asks again in a tab shown again, once its data is 3 minutes old", async () => {
    await mount(readAt(NOW, 7));
    await answer(Response.json(readAt(NOW, 7)));
    expect(answers).toHaveLength(1);
    setSystemTime(new Date(NOW + 170_000));
    await comeBack();
    expect(answers).toHaveLength(1);
    setSystemTime(new Date(NOW + 181_000));
    await comeBack();
    expect(answers).toHaveLength(2);
  });

  it("never goes back to older data, and doesn't call it a failure", async () => {
    await mount(readAt(NOW, 7));
    await answer(Response.json(readAt(NOW - 120_000, 3)));
    const kept = () => {
      expect(text(last())).toContain("|7 mm|");
      expect(text(last())).not.toContain("|3 mm|");
      expect(last().error).toBeNull();
      expect(text(last())).not.toContain("falhou");
    };
    kept();
    // The next refresh comes when it would have anyway.
    setSystemTime(new Date(NOW + 170_000));
    await comeBack();
    expect(answers).toHaveLength(1);
    setSystemTime(new Date(NOW + 181_000));
    await comeBack();
    expect(answers).toHaveLength(2);
    await answer(Response.json(readAt(NOW - 60_000, 3)));
    kept();
    setSystemTime(new Date(NOW + 362_000));
    await comeBack();
    await answer(Response.json(readAt(NOW + 300_000, 4)));
    expect(text(last())).toContain("|4 mm|");
  });

  it("goes on counting the age of data it keeps, with a slow clock", async () => {
    const read = NOW + HOUR;
    await mount(readAt(read, 7));
    await answer(Response.json(readAt(read - 60_000, 3)));
    setSystemTime(new Date(NOW + 181_000));
    await comeBack();
    await answer(Response.json(readAt(read - 60_000, 3)));
    await act(async () => {
      page.dispatchEvent(new Event("visibilitychange"));
    });
    expect(last().nowMs).toBe(read + 181_000);
  });

  it("asks again every 3 minutes", async () => {
    await mount(readAt(NOW, 7));
    // Query starts no timer without a browser, so only what it was told.
    const [observer] = client.getQueryCache().getAll()[0]?.observers ?? [];
    expect(observer?.options.refetchInterval).toBe(180_000);
  });

  it("moves the time on when the tab is shown again", async () => {
    await mount(readAt(NOW, 7));
    setSystemTime(new Date(NOW + 5 * HOUR));
    await act(async () => {
      page.dispatchEvent(new Event("visibilitychange"));
    });
    expect(text(last())).toContain(OLD_NOTE);
  });
});
