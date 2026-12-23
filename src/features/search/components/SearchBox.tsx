import {
  Combobox,
  Text,
  TextInput,
  useCombobox,
  VisuallyHidden,
} from "@mantine/core";
import { MagnifyingGlassIcon } from "@phosphor-icons/react";
import { useEffect, useMemo, useState } from "react";
import { isSearchable, matchItems, type SearchItem } from "../match";

const LABEL = "Buscar estação, rio ou cidade";
const KIND = { city: "Cidade", rain: "Chuva", level: "Nível de rio" };
/** The smallest comfortable touch target, in px. */
const TOUCH = 44;

const keyOf = (item: SearchItem) =>
  `${item.kind}:${item.kind === "city" ? item.code : item.id}`;

/** The dropdown's list; it needs a Combobox around it. */
export function SearchResults({
  results,
  query,
}: {
  results: SearchItem[];
  query: string;
}) {
  return (
    <Combobox.Options
      aria-label="Resultados da busca"
      mah="min(20rem, 40dvh)"
      style={{ overflowY: "auto", overscrollBehavior: "contain" }}
    >
      {results.map((item) => (
        <Combobox.Option
          key={keyOf(item)}
          value={keyOf(item)}
          mih={TOUCH}
          style={{ overflowWrap: "anywhere" }}
        >
          <Text size="sm">{item.name}</Text>
          <Text size="xs">
            {item.kind === "city"
              ? KIND.city
              : `${KIND[item.kind]} · ${item.city}`}
          </Text>
        </Combobox.Option>
      ))}
      {results.length === 0 && (
        <Combobox.Empty style={{ overflowWrap: "anywhere" }}>
          Nada encontrado para &quot;{query.trim()}&quot;
        </Combobox.Empty>
      )}
    </Combobox.Options>
  );
}

/** Finds stations and cities. The text never leaves the browser. */
export function SearchBox({
  items,
  onPick,
}: {
  items: SearchItem[];
  onPick: (item: SearchItem) => void;
}) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const results = useMemo(() => matchItems(items, query), [items, query]);
  const combobox = useCombobox({
    opened: open && isSearchable(query),
    onOpenedChange: setOpen,
  });

  // Enter takes the first result unless the arrows chose another. The list is
  // in the page only after this effect, hence the timeout.
  const { dropdownOpened, resetSelectedOption, selectFirstOption } = combobox;
  const shown = results.map(keyOf).join();
  useEffect(() => {
    resetSelectedOption();
    if (!dropdownOpened || !shown) return;
    const timer = setTimeout(selectFirstOption, 0);
    return () => clearTimeout(timer);
  }, [dropdownOpened, shown, resetSelectedOption, selectFirstOption]);

  return (
    // The dropdown renders in a portal, so the scrolling panel can't cut it.
    <Combobox
      store={combobox}
      onOptionSubmit={(key) => {
        const item = results.find((r) => keyOf(r) === key);
        combobox.closeDropdown();
        setQuery("");
        // On phones the open keyboard would cover the map.
        if (window.matchMedia("(pointer: coarse)").matches)
          (document.activeElement as HTMLElement | null)?.blur();
        if (item) onPick(item);
      }}
    >
      <Combobox.Target withExpandedAttribute autoComplete="off">
        <TextInput
          // "md" has 16px text: iOS zooms the page on anything smaller.
          size="md"
          styles={{ input: { minHeight: TOUCH } }}
          leftSection={<MagnifyingGlassIcon size={18} aria-hidden />}
          aria-label={LABEL}
          placeholder={LABEL}
          enterKeyHint="search"
          spellCheck={false}
          value={query}
          onChange={(event) => {
            setQuery(event.currentTarget.value);
            combobox.openDropdown();
          }}
          onClick={() => combobox.openDropdown()}
          onFocus={() => combobox.openDropdown()}
          onBlur={() => combobox.closeDropdown()}
        />
      </Combobox.Target>
      {/* The list itself says nothing to screen readers when it's empty. */}
      <VisuallyHidden role="status">
        {dropdownOpened && results.length === 0 ? "Nada encontrado" : ""}
      </VisuallyHidden>
      <Combobox.Dropdown>
        <SearchResults results={results} query={query} />
      </Combobox.Dropdown>
    </Combobox>
  );
}
