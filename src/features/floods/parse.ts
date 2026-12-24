export type ParsedFlood = {
  id: string; // `${day}|${street}|${direction}|${reference}|${HH:MM}`, "#2" if repeated
  day: string; // "2026-12-16", Brasília
  zone: string;
  district: string;
  street: string;
  direction: string | null;
  reference: string | null; // "" and "NAO INFORMADO" are null
  startsAt: Date;
  endsAt: Date | null;
  open: boolean; // CGE's "ativo"
  passable: boolean;
};

/** "2026-12-16" as "16/12/2026". */
const brazilian = (day: string) => day.split("-").reverse().join("/");

export function floodsUrl(day: string): string {
  return `https://www.cgesp.org/v3/alagamentos.jsp?dataBusca=${brazilian(day)}`;
}

/**
 * Real floods take under 700 characters, and names under 40. The patterns
 * below get slow on long ones, and would hold up the rain and the warnings.
 */
const MAX_FLOOD = 5_000;
const MAX_NAME = 200;

// In page order: a zone, then each district, its total and its floods.
const PARTS =
  /class="tit-bairros">(?<zone>[^<]{0,201})|class="bairro [^"]*">(?<district>[^<]{0,201})|class="total-pts [^"]*">\s*(?<total>\d+) pts?\.|(?<flood>class="ponto-de-alagamento")/g;
const STATUS = /<li class="(in)?ativo-(in)?transitavel"/g;
const WHERE =
  /col-local">De (?<from>[^<]*?) a (?<to>[^<]*)<br\/>(?<street>[^<]*)<\/li>/;
const COURSE =
  /">Sentido:(?<direction>[^<]*)<br\/>Referência:(?<reference>[^<]*)<\/li>/;
// The page's own echo of the day, and its count of each kind of flood.
const DATE_FIELD = /name="dataBusca" value="([^"]*)"/;
const SUMMARY = /<h1>(?:In)?[Tt]ransitáveis = (\d+) pts?<\/h1>/g;
const CLOCK = /^([01]\d|2[0-3]):[0-5]\d$/;
const ENTITIES: Record<string, string> = {
  amp: "&",
  apos: "'",
  gt: ">",
  lt: "<",
  quot: '"',
};

function fail(what: string): never {
  throw new Error(`CGE: ${what}`);
}

/** A field's text, with entities decoded and spaces collapsed. */
function clean(raw: string) {
  return raw
    .replace(/&(#x[\da-f]+|#\d+|\w+);/gi, (whole, name: string) => {
      if (name.startsWith("#"))
        return String.fromCodePoint(Number(`0${name.slice(1)}`));
      return ENTITIES[name] ?? fail(`unknown entity ${whole}`);
    })
    .replace(/\s+/g, " ")
    .trim();
}

const required = (raw: string, name: string) =>
  clean(raw) || fail(`empty ${name}`);

/** The name of a zone or district. PARTS reads one letter past the limit. */
const title = (raw: string, name: string) =>
  raw.length > MAX_NAME ? fail(`${name} too long`) : required(raw, name);

function optional(raw: string) {
  const text = clean(raw);
  return text === "" || text === "NAO INFORMADO" ? null : text;
}

/** A Brasília clock time. UTC−3 all year since 2019. */
function at(day: string, clock: string) {
  if (!CLOCK.test(clock)) fail(`unreadable time "${clock}"`);
  return new Date(`${day}T${clock}:00-03:00`);
}

function readFlood(html: string, day: string) {
  const statuses = [...html.matchAll(STATUS)];
  const [status] = statuses;
  const where = WHERE.exec(html)?.groups;
  const course = COURSE.exec(html)?.groups;
  if (!status || statuses.length > 1 || !where || !course)
    fail("unreadable flood");
  const { from = "", to = "", street = "" } = where;
  const startsAt = at(day, from);
  let endsAt = to.trim() ? at(day, to.trim()) : null;
  if (endsAt && endsAt < startsAt)
    endsAt = new Date(endsAt.getTime() + 24 * 60 * 60 * 1000);
  return {
    from,
    street: required(street, "street"),
    direction: optional(course.direction ?? ""),
    reference: optional(course.reference ?? ""),
    startsAt,
    endsAt,
    open: !status[1],
    passable: !status[2],
  };
}

/**
 * The floods on CGE's page for one day. Throws on anything it doesn't
 * recognise: a skipped flood is worse than a failed read.
 */
export function parseFloods(html: string, day: string): ParsedFlood[] {
  const start = html.indexOf('col-alagamentos"');
  const end = html.indexOf("col-alagamentos-resumo");
  if (start < 0 || end < start || !html.includes("</html>"))
    fail("incomplete page");
  // CGE answers a bad date with this and an empty list.
  if (html.includes("A data informada não está em um formato válido"))
    fail("invalid date");
  const shown = DATE_FIELD.exec(html)?.[1];
  if (shown !== brazilian(day)) fail(`page for "${shown ?? ""}", not ${day}`);
  const list = html.slice(start, end);

  const floods: ParsedFlood[] = [];
  const repeats = new Map<string, number>();
  let zone: string | undefined;
  let district: { name: string; total?: number; found: number } | undefined;
  const closeDistrict = () => {
    if (district && district.total !== district.found)
      fail(`${district.name}: ${district.found} of ${district.total} floods`);
  };

  const parts = [...list.matchAll(PARTS)];
  parts.forEach((part, i) => {
    const found = part.groups ?? {};
    if (found.zone !== undefined) {
      zone = title(found.zone, "zone");
    } else if (found.district !== undefined) {
      closeDistrict();
      district = { name: title(found.district, "district"), found: 0 };
    } else if (found.total !== undefined) {
      if (!district || district.total !== undefined) fail("stray total");
      district.total = Number(found.total);
    } else {
      if (!zone || !district) fail("flood outside a district");
      const block = list.slice(part.index, parts[i + 1]?.index);
      if (block.length > MAX_FLOOD) fail("flood too long");
      const { from, ...flood } = readFlood(block, day);
      const { street, direction, reference } = flood;
      const key = [day, street, direction, reference, from].join("|");
      const count = (repeats.get(key) ?? 0) + 1;
      repeats.set(key, count);
      district.found++;
      floods.push({
        id: count > 1 ? `${key}#${count}` : key,
        day,
        zone,
        district: district.name,
        ...flood,
      });
    }
  });
  closeDistrict();

  // A district whose markup PARTS misses has no total to check.
  const counts = [...html.matchAll(SUMMARY)].map((m) => Number(m[1]));
  if (counts.length !== 4) fail("unreadable summary");
  const sum = counts.reduce((a, b) => a + b);
  if (sum !== floods.length)
    fail(`${floods.length} floods, summary says ${sum}`);

  if (floods.length === 0 && !list.includes("Não há registros"))
    fail("no floods and no dry day text");
  return floods;
}
