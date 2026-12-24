import { Alert, Button, Skeleton } from "@mantine/core";
import { WarningCircleIcon } from "@phosphor-icons/react";

/** While there is no data: loading, or an error that can be tried again. */
export function LoadState({
  error,
  onRetry,
}: {
  error: Error | null;
  onRetry: () => void;
}) {
  if (!error)
    return (
      <Skeleton h={160} role="status" aria-label="Carregando alagamentos" />
    );
  return (
    <Alert
      color="red"
      variant="light"
      icon={<WarningCircleIcon />}
      title="Não foi possível carregar os alagamentos."
    >
      <Button size="xs" color="red" onClick={onRetry}>
        Tentar de novo
      </Button>
    </Alert>
  );
}
