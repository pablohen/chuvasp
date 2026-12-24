import { afterEach, beforeEach, expect, it } from "bun:test";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  act,
  type ComponentProps,
  isValidElement,
  type ReactNode,
} from "react";
import type { Root } from "react-dom/client";
import { type City, cityNamed, middleOf } from "~/features/area/cities";
import { SearchBox } from "~/features/search/components/SearchBox";
import { openTestRoot } from "~/lib/test-root";
import type { NowResponse, RainSearch } from "../schemas";
import { NearMe } from "./NearMe";
import { RainPanel } from "./RainPanel";
import { RainView } from "./RainView";

const AT = new Date().toISOString();
const campinas = cityNamed("Campinas") as City;
const osasco = cityNamed("Osasco") as City;
/** The visitor is in Osasco. */
const HERE = middleOf(osasco);
const { lat, lon } = HERE;
const shapes = {
  [osasco.code]: [
    [
      [lon - 0.1, lat - 0.1],
      [lon + 0.1, lat - 0.1],
      [lon + 0.1, lat + 0.1],
      [lon - 0.1, lat + 0.1],
    ] as [number, number][],
  ],
};
const now: NowResponse = {
  generatedAt: AT,
  snapshotAt: AT,
  sources: [],
  stations: [
    {
      id: "1",
      name: "Centro",
      owner: "SAISP",
      city: "Osasco",
      ...HERE,
      gap: 10,
      lastAt: AT,
      h1: 0,
      h6: 0,
      h24: 0,
    },
  ],
};

const scope = globalThis as Record<string, unknown>;
let root: Root;
let client: QueryClient;
let tree: ReactNode;
/** What went to the URL, which the server receives. */
let written: Partial<RainSearch>[];

/** Runs the view's hooks and keeps what it returns, without rendering it. */
function Probe() {
  tree = RainView({ search: {}, onSearchChange: (p) => written.push(p) });
  return null;
}

function find<P>(node: ReactNode, type: (props: P) => ReactNode): P {
  const look = (at: ReactNode): P | undefined => {
    if (Array.isArray(at)) {
      for (const one of at) {
        const found = look(one);
        if (found) return found;
      }
      return undefined;
    }
    if (!isValidElement<{ children?: ReactNode }>(at)) return undefined;
    return at.type === type ? (at.props as P) : look(at.props.children);
  };
  const found = look(node);
  if (!found) throw new Error(`no ${type.name}`);
  return found;
}
const panel = () => find<ComponentProps<typeof RainPanel>>(tree, RainPanel);
const pick = () =>
  act(async () =>
    find<ComponentProps<typeof SearchBox>>(panel().search, SearchBox).onPick({
      kind: "city",
      code: campinas.code,
      name: campinas.name,
    }),
  );
const locate = () =>
  act(async () =>
    find<ComponentProps<typeof NearMe>>(
      panel().nearMe(null),
      NearMe,
    ).onPosition(HERE, shapes),
  );

beforeEach(async () => {
  written = [];
  scope.window = { setInterval, clearInterval };
  scope.IS_REACT_ACT_ENVIRONMENT = true;
  client = new QueryClient();
  client.setQueryData(["now"], now);
  root = openTestRoot();
  await act(async () =>
    root.render(
      <QueryClientProvider client={client}>
        <Probe />
      </QueryClientProvider>,
    ),
  );
});
afterEach(async () => {
  await act(async () => root.unmount());
  client.clear();
  delete scope.window;
  delete scope.IS_REACT_ACT_ENVIRONMENT;
});

it("drops the chosen city's link when the visitor asks what is near", async () => {
  await pick();
  expect(panel().city).toBe(campinas);
  written = [];
  await locate();
  expect(panel().city).toBeUndefined();
  expect(panel().nearOpen).toBe(true);
  expect(panel().visitorCities).toEqual([osasco.code]);
  // Neither the city nor the region of the visitor may reach the server.
  expect(written).toEqual([]);
});

it("drops what is near when the visitor chooses a city", async () => {
  await locate();
  await pick();
  expect(panel().city).toBe(campinas);
  expect(panel().nearOpen).toBe(false);
  expect(panel().visitorCities).toEqual([]);
  expect(written).toEqual([{ region: campinas.region }]);
});
