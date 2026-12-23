import { Anchor, AppShell, Group, Text } from "@mantine/core";
import { CloudRainIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import { ColorSchemeToggle } from "./color-scheme-toggle";

/** Exact, or a day's page would mark the history as the current page. */
const EXACT = { exact: true, includeSearch: false };
const CURRENT = { style: { fontWeight: 600 } };

/** Every page's header. Goes inside an AppShell with a 56 px header. */
export function AppHeader() {
  return (
    <AppShell.Header>
      <Group h="100%" px="md" justify="space-between" wrap="nowrap" gap={8}>
        <Anchor
          c="inherit"
          underline="never"
          renderRoot={(props) => (
            <Link
              {...props}
              to="/"
              activeOptions={EXACT}
              aria-label="ChuvaSP, mapa"
            />
          )}
        >
          <Group gap={6} wrap="nowrap">
            <CloudRainIcon
              size={26}
              weight="duotone"
              color="var(--mantine-primary-color-filled)"
              aria-hidden
            />
            <Text fw={700}>ChuvaSP</Text>
          </Group>
        </Anchor>
        <Group gap={8} wrap="nowrap">
          <Group component="nav" gap={10} wrap="nowrap" aria-label="Páginas">
            {(
              [
                ["/floods", "Alagamentos"],
                ["/about", "Sobre"],
              ] as const
            ).map(([to, label]) => (
              <Anchor
                key={to}
                size="sm"
                py={6}
                underline="hover"
                renderRoot={(props) => (
                  <Link
                    {...props}
                    to={to}
                    activeOptions={EXACT}
                    activeProps={CURRENT}
                  />
                )}
              >
                {label}
              </Anchor>
            ))}
          </Group>
          <ColorSchemeToggle />
        </Group>
      </Group>
    </AppShell.Header>
  );
}
