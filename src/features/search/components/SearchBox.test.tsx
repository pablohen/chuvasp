import { Combobox, MantineProvider, useCombobox } from "@mantine/core";
import { describe, expect, it } from "bun:test";
import { renderToStaticMarkup } from "react-dom/server";
import type { SearchItem } from "../match";
import { SearchBox, SearchResults } from "./SearchBox";

const ITEMS: SearchItem[] = [
  { kind: "city", code: "3534401", name: "Osasco" },
  { kind: "rain", id: "1", name: "Mooca", city: "São Paulo" },
  { kind: "level", id: "2", name: "Rio Tietê", city: "Guarulhos" },
];

function Results(props: { results: SearchItem[]; query: string }) {
  return (
    <Combobox store={useCombobox()}>
      <SearchResults {...props} />
    </Combobox>
  );
}
const render = (node: React.ReactNode) =>
  renderToStaticMarkup(<MantineProvider>{node}</MantineProvider>);

describe("SearchBox", () => {
  it("renders a labelled, closed combobox", () => {
    const html = render(<SearchBox items={ITEMS} onPick={() => {}} />);
    expect(html).toContain('placeholder="Buscar estação, rio ou cidade"');
    expect(html).toContain('aria-label="Buscar estação, rio ou cidade"');
    expect(html).toContain('role="combobox"');
    expect(html).toContain('aria-expanded="false"');
  });

  it("shows each result's type in words, and its city", () => {
    const html = render(<Results results={ITEMS} query="o" />);
    expect(html.match(/role="option"/g)).toHaveLength(3);
    for (const text of [
      ">Cidade<",
      ">Chuva · São Paulo<",
      ">Nível de rio · Guarulhos<",
    ])
      expect(html).toContain(text);
  });

  it("says when nothing matches", () => {
    const html = render(<Results results={[]} query=" xyz " />);
    expect(html).toContain("Nada encontrado para &quot;xyz&quot;");
    expect(html).not.toContain('role="option"');
  });
});
