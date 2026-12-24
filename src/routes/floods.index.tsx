import { createFileRoute } from "@tanstack/react-router";
import { FloodHistory } from "~/features/floods/components/FloodHistory";
import { useFloodHistory } from "~/features/floods/use-flood-history";
import { ContentPage } from "~/lib/content-page";
import { pageHead } from "~/lib/page-head";

/** The flood history since 2025. */
export const Route = createFileRoute("/floods/")({
  head: () =>
    pageHead(
      "Histórico de alagamentos em São Paulo",
      "Os dias com ruas alagadas na cidade de São Paulo desde 2025 e as ruas com mais registros, segundo o CGE.",
      "/floods",
    ),
  component: FloodsPage,
});

function FloodsPage() {
  const { data, error, retry } = useFloodHistory();
  return (
    <ContentPage maxWidth={1320}>
      <FloodHistory data={data} error={error} onRetry={retry} />
    </ContentPage>
  );
}
