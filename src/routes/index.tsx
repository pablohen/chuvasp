import { Container, Title } from "@mantine/core";
import { createFileRoute } from "@tanstack/react-router";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
  return (
    <Container py="xl">
      <Title order={1}>ChuvaSP</Title>
    </Container>
  );
}
