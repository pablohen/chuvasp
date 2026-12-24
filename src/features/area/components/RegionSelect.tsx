import { NativeSelect } from "@mantine/core";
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
  return (
    <NativeSelect
      // "md" has 16px text: iOS zooms the page on anything smaller.
      size="md"
      label="Região"
      value={scope}
      onChange={(event) => onScope(event.currentTarget.value as Scope)}
      data={OPTIONS}
    />
  );
}
