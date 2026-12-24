import { Anchor, AppShell, Group, Text } from "@mantine/core";
import { CloudRainIcon } from "@phosphor-icons/react";
import { Link } from "@tanstack/react-router";
import classes from "./app-header.module.css";
import { ColorSchemeToggle } from "./color-scheme-toggle";

/** Exact, or a day's page would mark the history as the current page. */
const EXACT = { exact: true, includeSearch: false };
const CURRENT = { style: { fontWeight: 600 } };

/** Every page's header. Goes inside an AppShell with a 56 px header. */
export function AppHeader() {
  return (
    <AppShell.Header>
      <div className={classes.bar}>
        <div className={classes.row}>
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
                className={classes.logo}
                size={26}
                weight="duotone"
                color="var(--mantine-primary-color-filled)"
                aria-hidden
              />
              <Text fw={700} className={classes.name}>
                ChuvaSP
              </Text>
            </Group>
          </Anchor>
          <div className={classes.end}>
            <nav className={classes.nav} aria-label="Páginas">
              {(
                [
                  ["/cities", "Cidades"],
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
            </nav>
            <ColorSchemeToggle />
          </div>
        </div>
      </div>
    </AppShell.Header>
  );
}
