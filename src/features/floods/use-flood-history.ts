import { queryOptions, useQuery } from "@tanstack/react-query";
import type { z } from "zod";
import { isUnsettled } from "./days";
import {
  FloodDayResponseSchema,
  FloodHistoryResponseSchema,
} from "./history-schemas";
import { serverNow } from "./history-text";

/** As long as the browser keeps a response. */
const REFRESH_MS = 60_000;

/** The server has no such day: it is outside the history. */
class MissingError extends Error {}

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
    missing: error instanceof MissingError,
    retry: () => void query.refetch(),
  };
}

export const useFloodHistory = () =>
  resultOf(
    useQuery(floodQuery("/api/floods", FloodHistoryResponseSchema, false)),
  );

/** One day. The returned `nowMs` follows the server's clock. */
export function useFloodDay(day: string, browserMs: number) {
  const query = useQuery({
    ...floodDayQuery(day, browserMs),
    refetchInterval: ({ state }) =>
      floodDayQuery(day, serverNow(state.data, state.dataUpdatedAt, browserMs))
        .refetchInterval as number | false,
  });
  return {
    ...resultOf(query),
    nowMs: serverNow(query.data, query.dataUpdatedAt, browserMs),
  };
}
