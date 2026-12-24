import { useQuery } from "@tanstack/react-query";
import { NowResponseSchema } from "./schemas";

const REFRESH_MS = 180_000;

async function fetchNow(signal: AbortSignal) {
  const res = await fetch("/api/now?area=state", { signal });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return NowResponseSchema.parse(await res.json());
}

/**
 * The latest readings, refreshed every 3 minutes while the tab is visible and
 * whenever it comes back into focus.
 */
export function useNow() {
  const query = useQuery({
    queryKey: ["now"],
    queryFn: ({ signal }) => fetchNow(signal),
    refetchInterval: REFRESH_MS,
    staleTime: 30_000,
    // The server already waits 5 s for the database: with the default three
    // retries, an outage would take half a minute to show.
    retry: 1,
  });
  return {
    data: query.data,
    /** A first load that failed: there's nothing to show. */
    error: query.data ? null : query.error,
    /** A refresh failed; `data` is the previous one. */
    refreshFailed: query.isRefetchError,
    loading: query.isFetching,
    retry: () => void query.refetch(),
  };
}
