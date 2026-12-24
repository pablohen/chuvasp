import { useInterval } from "@mantine/hooks";
import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { fetchCity } from "./load";
import type { CityResponse } from "./schemas";

/** As long as the browser keeps a response. */
const REFRESH_MS = 60_000;
const NOT_LOADED = new Error("The loader had no data");

/**
 * The time by the server's clock. Until the page has mounted (`browserMs` is
 * null) it is the moment of the data, so the first render is the same on both
 * sides. `receivedMs` is when the data arrived, by the browser's clock.
 */
export const cityNow = (
  generatedAt: string,
  receivedMs: number,
  browserMs: number | null,
): number =>
  Date.parse(generatedAt) + Math.max(0, (browserMs ?? 0) - receivedMs);

/** The loader's data, refreshed every minute while the tab is visible. */
export function useCity(slug: string, initial: CityResponse | null) {
  const query = useQuery({
    queryKey: ["city", slug],
    queryFn: ({ signal }) => fetchCity(slug, signal),
    initialData: initial ?? undefined,
    refetchInterval: REFRESH_MS,
    staleTime: REFRESH_MS,
    // One, as in `useNow`: the server already waits 5 s for the database.
    retry: 1,
  });
  const { data, dataUpdatedAt } = query;

  const [browserMs, setBrowserMs] = useState<number | null>(null);
  useEffect(() => setBrowserMs(Date.now()), []);
  useInterval(() => setBrowserMs(Date.now()), 30_000, { autoInvoke: true });

  // The server's page already says that it failed: only a new try shows as one.
  const [asked, setAsked] = useState(false);
  const trying = asked && query.isFetching;
  return {
    data,
    /** With data, the last refresh failed. */
    error: query.error ?? (data || trying ? null : NOT_LOADED),
    retry: () => {
      setAsked(true);
      void query.refetch();
    },
    nowMs: data ? cityNow(data.generatedAt, dataUpdatedAt, browserMs) : 0,
  };
}
