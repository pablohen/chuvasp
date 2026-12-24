import { useQuery } from "@tanstack/react-query";
import { useEffect, useState } from "react";
import { serverTime } from "~/lib/server-time";
import { fetchCity } from "./load";
import type { CityResponse } from "./schemas";

/** As often as the map; the sources are read every 15 minutes. */
const REFRESH_MS = 180_000;
const TICK_MS = 30_000;
/**
 * When the page's own data arrived: long ago, so that it is asked for again at
 * once. Not 0, which Query reads as no data: each new try would hide the error.
 */
const FROM_PAGE = 1;
const NOT_LOADED = new Error("The loader had no data");

/**
 * The moment to tell ages from. Until the page has mounted (`browserMs` is
 * null) it is the data's, so the first render is the same on both sides. Then
 * it is the later of both clocks: the browser's may be slow, and a page that
 * the browser kept for hours may look just received.
 */
export const cityNow = (
  generatedAt: string,
  receivedMs: number,
  browserMs: number | null,
): number =>
  browserMs === null
    ? Date.parse(generatedAt)
    : Math.max(browserMs, serverTime(generatedAt, receivedMs, browserMs));

/** `receivedMs` is by the browser's clock; null for the loader's data. */
type Shown = { city: CityResponse; receivedMs: number | null };

/**
 * The loader's data, asked for again on mount and then every 3 minutes while
 * the tab is visible.
 */
export function useCity(slug: string, initial: CityResponse | null) {
  const query = useQuery({
    queryKey: ["city", slug],
    queryFn: async ({ signal, client, queryKey }): Promise<Shown> => {
      const city = await fetchCity(slug, signal);
      const shown = client.getQueryData<Shown>(queryKey);
      // The CDN's answer may be older than the page: going back could hide a
      // warning that has just begun.
      return shown && shown.city.generatedAt > city.generatedAt
        ? shown
        : { city, receivedMs: Date.now() };
    },
    initialData: initial ? { city: initial, receivedMs: null } : undefined,
    initialDataUpdatedAt: FROM_PAGE,
    refetchInterval: REFRESH_MS,
    staleTime: REFRESH_MS,
    // One, as in `useNow`: the server already waits 5 s for the database.
    retry: 1,
  });
  const { refetch } = query;
  const data = query.data?.city;

  const [clock, setClock] = useState<{ mounted: number; now: number } | null>(
    null,
  );
  useEffect(() => {
    const mounted = Date.now();
    const tick = () => setClock({ mounted, now: Date.now() });
    // Back or forward may bring the page as it was left, without a new mount.
    const back = (event: PageTransitionEvent) => {
      if (!event.persisted) return;
      tick();
      void refetch({ cancelRefetch: false });
    };
    tick();
    const timer = setInterval(tick, TICK_MS);
    window.addEventListener("visibilitychange", tick);
    window.addEventListener("pageshow", back);
    return () => {
      clearInterval(timer);
      window.removeEventListener("visibilitychange", tick);
      window.removeEventListener("pageshow", back);
    };
  }, [refetch]);

  // Only a try the visitor asked for shows as one, never an automatic refresh.
  const [asked, setAsked] = useState(false);
  const received = query.data?.receivedMs ?? clock?.mounted ?? 0;
  return {
    data,
    /** With data, the last refresh failed. */
    error: query.error ?? (data ? null : NOT_LOADED),
    /** Without data, a try that the visitor asked for. */
    retrying: !data && asked && query.isFetching,
    retry: () => {
      setAsked(true);
      void refetch().finally(() => setAsked(false));
    },
    nowMs: data ? cityNow(data.generatedAt, received, clock?.now ?? null) : 0,
  };
}
