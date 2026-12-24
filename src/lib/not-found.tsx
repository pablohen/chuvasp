import { Anchor, Container, Stack, Text, Title } from "@mantine/core";
import { Link } from "@tanstack/react-router";

/** Every page that doesn't exist. */
export function NotFound() {
  return (
    <Container size="sm" py="xl">
      {/* React hoists this into <head>, over the home page's title. */}
      <title>Página não encontrada · ChuvaSP</title>
      <Stack align="center" gap="xs">
        <Title order={1} size="h2">
          Página não encontrada
        </Title>
        <Text c="dimmed" ta="center">
          O endereço pode estar errado.
        </Text>
        <Anchor renderRoot={(props) => <Link {...props} to="/" />}>
          Voltar ao mapa
        </Anchor>
      </Stack>
    </Container>
  );
}
