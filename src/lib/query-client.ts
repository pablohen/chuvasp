import { QueryClient } from "@tanstack/react-query";

/**
 * TanStack Query defaults for the app. Queries only run in the browser, so one
 * client per page load is enough. Only a city's page has readings in its HTML:
 * they come from its loader, and its query starts from them.
 */
export function createQueryClient() {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // Three tries with Query's backoff (1 s, 2 s, 4 s) before showing
        // an error; mobile networks drop requests now and then.
        retry: 3,
        refetchOnWindowFocus: true,
        // Data you left a while ago stays in memory for coming back.
        gcTime: 15 * 60_000,
      },
    },
  });
}
