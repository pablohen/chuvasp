import { Group, NativeSelect, Text } from "@mantine/core";
import { useId } from "react";
import { SCOPES, type Scope, scopeName } from "../regions";

const OPTIONS = SCOPES.map((scope) => ({
  value: scope,
  label: scopeName(scope),
}));

/** What the lists and the warnings are limited to; the map shows it all. */
export function RegionSelect({
  scope,
  onScope,
}: {
  scope: Scope;
  onScope: (scope: Scope) => void;
}) {
  const id = useId();
  return (
    // On one line: the panel is small on phones.
    <Group gap="sm" wrap="nowrap">
      <Text component="label" htmlFor={id} size="sm" fw={600}>
        Região
      </Text>
      <NativeSelect
        id={id}
        flex={1}
        // "md" has 16px text: iOS zooms the page on anything smaller.
        size="md"
        value={scope}
        onChange={(event) => onScope(event.currentTarget.value as Scope)}
        data={OPTIONS}
      />
    </Group>
  );
}
