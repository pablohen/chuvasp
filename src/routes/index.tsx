import { createFileRoute } from "@tanstack/react-router";
import { RainView } from "~/features/rain/components/RainView";
import { RainSearchSchema } from "~/features/rain/schemas";
import { canonical } from "~/lib/page-head";

/** The map; its window and selected station live in the query. */
export const Route = createFileRoute("/")({
  validateSearch: RainSearchSchema,
  // The title and description are the root's.
  head: () => ({ links: [canonical("/")] }),
  component: MapPage,
});

function MapPage() {
  const search = Route.useSearch();
  const navigate = Route.useNavigate();
  return (
    <RainView
      search={search}
      onSearchChange={(patch) =>
        navigate({
          search: (s) => ({ ...s, ...patch }),
          replace: true,
          // Or the router puts the panel's scroll back where it was.
          resetScroll: false,
        })
      }
    />
  );
}
