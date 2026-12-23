import { useQuery } from "@tanstack/react-query";
import type { z } from "zod";
import {
  FloodDayResponseSchema,
  FloodHistoryResponseSchema,
} from "./history-schemas";

/** As long as the browser keeps a response. */
const REFRESH_MS = 60_000;

function useFloodApi<T>(path: string, schema: z.ZodType<T>, live: boolean) {
  const query = useQuery({
    queryKey: ["floods", path],
    queryFn: async ({ signal }) => {
      const res = await fetch(path, { signal });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return schema.parse(await res.json());
    },
    refetchInterval: live && REFRESH_MS,
    staleTime: REFRESH_MS,
    // As in `useNow`: the server already waits 5 s for the database.
    retry: 1,
  });
  return {
    data: query.data,
    /** A first load that failed; after that the previous data stays. */
    error: query.data ? null : query.error,
    retry: () => void query.refetch(),
  };
}

export const useFloodHistory = () =>
  useFloodApi("/api/floods", FloodHistoryResponseSchema, false);

/** One day; today's floods are refreshed every minute. */
export const useFloodDay = (day: string, isToday: boolean) =>
  useFloodApi(`/api/floods/${day}`, FloodDayResponseSchema, isToday);
