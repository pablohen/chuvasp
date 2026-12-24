import { queryOptions, useQuery } from "@tanstack/react-query";
import type { z } from "zod";
import { isUnsettled } from "./days";
import {
  type FloodDayResponse,
  FloodDayResponseSchema,
  FloodHistoryResponseSchema,
} from "./history-schemas";
import { serverNow } from "./history-text";

/** As long as the browser keeps a response. */
const REFRESH_MS = 60_000;

/** The server has no such day: it is outside the history. */
class MissingError extends Error {}

type State = { data?: unknown; error: Error | null };
/** Asking again would show the page as loading, then as not found again. */
const isMissing = ({ data, error }: State) =>
  !data && error instanceof MissingError;

const floodQuery = <T>(path: string, schema: z.ZodType<T>, live: boolean) =>
  queryOptions({
    queryKey: ["floods", path],
    queryFn: async ({ signal }) => {
      const res = await fetch(path, { signal });
      if (res.status === 404) throw new MissingError("HTTP 404");
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return schema.parse(await res.json());
    },
    refetchInterval: live && REFRESH_MS,
    staleTime: REFRESH_MS,
    refetchOnWindowFocus: ({ state }) => !isMissing(state),
    refetchOnReconnect: ({ state }) => !isMissing(state),
    // One, as in `useNow`: the server already waits 5 s for the database.
    retry: (failures, error) =>
      failures < 1 && !(error instanceof MissingError),
  });

/** Today's and yesterday's floods can still change, so they are refreshed. */
export const floodDayQuery = (day: string, nowMs: number) =>
  floodQuery(
    `/api/floods/${day}`,
    FloodDayResponseSchema,
    isUnsettled(day, nowMs),
  );

export function resultOf<T>(query: {
  data: T | undefined;
  error: Error | null;
  refetch: () => unknown;
}) {
  // After a first load, a failure leaves the previous data in place.
  const error = query.data ? null : query.error;
  return {
    data: query.data,
    error,
    missing: isMissing(query),
    retry: () => void query.refetch(),
  };
}

export const useFloodHistory = () =>
  resultOf(
    useQuery(floodQuery("/api/floods", FloodHistoryResponseSchema, false)),
  );

/** How often to refresh a day, by the server's clock. */
export function refreshEvery(
  day: string,
  state: State & { data?: FloodDayResponse; dataUpdatedAt: number },
  browserMs: number,
): number | false {
  const nowMs = serverNow(state.data, state.dataUpdatedAt, browserMs);
  return !isMissing(state) && isUnsettled(day, nowMs) && REFRESH_MS;
}

/** One day. The returned `nowMs` follows the server's clock. */
export function useFloodDay(day: string, browserMs: number) {
  const query = useQuery({
    ...floodDayQuery(day, browserMs),
    refetchInterval: ({ state }) => refreshEvery(day, state, browserMs),
  });
  return {
    ...resultOf(query),
    nowMs: serverNow(query.data, query.dataUpdatedAt, browserMs),
  };
}
