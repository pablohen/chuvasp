import { useQuery } from "@tanstack/react-query";
import { HistoryResponseSchema } from "~/features/rain/schemas";

/** As long as the CDN keeps a response. */
const REFRESH_MS = 10 * 60_000;

async function fetchHistory(id: string, signal: AbortSignal) {
  const res = await fetch(`/api/stations/${encodeURIComponent(id)}`, {
    signal,
  });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return HistoryResponseSchema.parse(await res.json());
}

/** The last 24 hours of the open station; nothing is fetched without one. */
export function useHistory(id: string | undefined) {
  const query = useQuery({
    queryKey: ["history", id],
    queryFn: ({ signal }) => fetchHistory(id ?? "", signal),
    enabled: id !== undefined,
    refetchInterval: REFRESH_MS,
    staleTime: REFRESH_MS,
    // The server already retries SIBH once.
    retry: 1,
  });
  return {
    data: query.data,
    /** A first load that failed; after that the previous data stays. */
    error: query.data ? null : query.error,
    loading: query.isFetching,
  };
}
