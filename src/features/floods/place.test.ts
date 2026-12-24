import { describe, expect, it } from "bun:test";
import checked from "./fixtures/checked-places.json";
import { parseFloods } from "./parse";
import {
  indexStreets,
  knowsDistrict,
  loadStreets,
  onceLoaded,
  type Place,
  placeFlood,
} from "./place";

// A made-up city: metres east and north of a corner, turned into degrees.
const LON = -46.7;
const LAT = -23.6;
const deg = ([x, y]: number[]): [number, number] => [
  Math.round((LON + x! / 101_900) * 1e5) / 1e5,
  Math.round((LAT + y! / 110_750) * 1e5) / 1e5,
];
const box = (x0: number, y0: number, x1: number, y1: number) => [
  [x0, y0],
  [x1, y0],
  [x1, y1],
  [x0, y1],
  [x0, y0],
];

/** Sé is 5 km wide; Lapa is far to the east. */
const DISTRICTS = {
  SE: [box(0, 0, 5000, 5000).map(deg)],
  LAPA: [box(20_000, 0, 25_000, 5000).map(deg)],
};

/** Each street: its names and its pieces in metres. */
const city = (
  ...streets: [names: string | string[], ...lines: number[][][]][]
) =>
  indexStreets(
    streets.map(([names, ...lines]) => [
      [names].flat(),
      lines.map((line) => {
        const points = line.map((p) => deg(p).map((v) => Math.round(v * 1e5)));
        return points.flatMap((p, i) =>
          p.map((v, axis) => v - (points[i - 1]?.[axis] ?? 0)),
        );
      }),
    ]),
    DISTRICTS,
  );

const place = (
  streets: ReturnType<typeof city>,
  street: string,
  reference: string | null = null,
  district = "Sé",
) => placeFlood({ street, reference, district }, streets);

/** Metres from the point where the flood was placed to (x, y). */
const metresFrom = (found: Place, x: number, y: number) => {
  if (found.precision !== "intersection") throw new Error(found.precision);
  const [lon, lat] = found.at;
  return Math.hypot((lon - LON) * 101_900 - x, (lat - LAT) * 110_750 - y);
};

/** Metres from a point to the nearest of some lines, all in degrees. */
function metresToLines(point: number[], lines: number[][][]): number {
  const metres = ([lon, lat]: number[]) => [
    (lon! - point[0]!) * 101_900,
    (lat! - point[1]!) * 110_750,
  ];
  return Math.min(
    ...lines.flatMap((line) =>
      line.map((end, i) => {
        const [ax, ay] = metres(line[i - 1] ?? end) as [number, number];
        const [bx, by] = metres(end) as [number, number];
        const [dx, dy] = [bx - ax, by - ay];
        const along = -(ax * dx + ay * dy) / (dx * dx + dy * dy || 1);
        const t = Math.max(0, Math.min(1, along));
        return Math.hypot(ax + t * dx, ay + t * dy);
      }),
    ),
  );
}

const main: [string, number[][]] = [
  "Rua Principal",
  [
    [1000, 1000],
    [2000, 1000],
  ],
];

describe("placeFlood, at a crossing", () => {
  it("finds where two streets cross, even without a shared point", () => {
    const streets = city(main, [
      "Rua Um",
      [
        [1500, 0],
        [1500, 2000],
      ],
    ]);
    expect(
      metresFrom(place(streets, "R PRINCIPAL", "R UM"), 1500, 1000),
    ).toBeLessThan(3);
  });

  it("accepts a gap of 30 m, not 32 m, and marks the flooded street", () => {
    const near = city(main, [
      "Rua Um",
      [
        [1500, 1029.8],
        [1500, 2000],
      ],
    ]);
    expect(
      metresFrom(place(near, "R PRINCIPAL", "R UM"), 1500, 1000),
    ).toBeLessThan(3);
    const far = city(main, [
      "Rua Um",
      [
        [1500, 1032],
        [1500, 2000],
      ],
    ]);
    expect(place(far, "R PRINCIPAL", "R UM").precision).toBe("street");
  });

  it("doesn't choose between two crossings over 200 m apart", () => {
    const at = (x: number): number[][] => [
      [x, 900],
      [x, 1100],
    ];
    const apart = city(main, ["Rua Um", at(1200), at(1450)]);
    expect(place(apart, "R PRINCIPAL", "R UM").precision).toBe("street");
    // The two carriageways of an avenue.
    const together = city(main, ["Rua Um", at(1200), at(1240)]);
    expect(place(together, "R PRINCIPAL", "R UM").precision).toBe(
      "intersection",
    );
  });

  it("finds no corner between two streets side by side", () => {
    const streets = city(main, [
      "Rua Um",
      [
        [1000, 1025],
        [2000, 1025],
      ],
    ]);
    expect(place(streets, "R PRINCIPAL", "R UM").precision).toBe("street");
  });

  it("doesn't choose a corner when they come close again further on", () => {
    const streets = city(main, [
      "Rua Um",
      [
        [1100, 1000],
        [1100, 500],
      ],
      [
        [1700, 1025],
        [1700, 1500],
      ],
    ]);
    expect(place(streets, "R PRINCIPAL", "R UM").precision).toBe("street");
  });

  it("follows a street up to 1 km out of the district", () => {
    const highway: [string, number[][]] = [
      "Avenida Longa",
      [
        [4000, 500],
        [9000, 500],
      ],
    ];
    const at = (x: number) =>
      city(highway, [
        "Rua Um",
        [
          [x, 400],
          [x, 600],
        ],
      ]);
    expect(
      metresFrom(place(at(5900), "AV LONGA", "R UM"), 5900, 500),
    ).toBeLessThan(3);
    expect(place(at(6100), "AV LONGA", "R UM").precision).toBe("street");
  });

  it("ignores the same crossing elsewhere in the city", () => {
    const cross = (x: number, y: number): [string, number[][]][] => [
      [
        "Rua Recife",
        [
          [x - 200, y],
          [x + 200, y],
        ],
      ],
      [
        "Rua Vitória",
        [
          [x, y - 200],
          [x, y + 200],
        ],
      ],
    ];
    const streets = city(...cross(1000, 1000), ...cross(22_000, 1000));
    expect(
      metresFrom(
        place(streets, "RUA RECIFE", "RUA VITÓRIA e arredores"),
        1000,
        1000,
      ),
    ).toBeLessThan(3);
  });
});

describe("placeFlood, on a riverside highway", () => {
  // One carriageway on each bank, drawn the way its traffic goes.
  const streets = city(
    [
      "Marginal Tietê (Expressa)",
      [
        [2000, 1150],
        [1000, 1150],
      ],
      [
        [1000, 1000],
        [2000, 1000],
      ],
    ],
    [
      "Ponte do Limão",
      [
        [1500, 900],
        [1500, 1250],
      ],
    ],
  );

  it("marks the bank that CGE's code names", () => {
    for (const [street, y] of [
      ["MARGINAL TIETE ASCB EXPRESSA", 1150],
      ["MARGINAL TIETE CBAS CENTRAL", 1000],
    ] as const) {
      const found = place(streets, street, "PTE DO LIMAO");
      expect(metresFrom(found, 1500, y)).toBeLessThan(3);
      const whole = place(streets, street);
      if (whole.precision !== "street") throw new Error(whole.precision);
      expect(whole.lines.flat().map(([, lat]) => lat)).toEqual(
        Array(2).fill(deg([0, y])[1]),
      );
    }
  });

  it("marks the bank that CGE's direction names", () => {
    for (const [direction, y] of [
      ["A SENNA/CASTELO B - CENTRAL", 1150],
      ["CASTELO B/A SENNA - EXP", 1000],
    ] as const) {
      const found = placeFlood(
        {
          street: "MARGINAL TIETE",
          reference: "PTE DO LIMAO",
          district: "Sé",
          direction,
        },
        streets,
      );
      expect(metresFrom(found, 1500, y)).toBeLessThan(3);
    }
  });

  it.each([undefined, null, "AMBOS"])(
    "marks both banks, not a point, when the direction is %p",
    (direction) => {
      const found = placeFlood(
        {
          street: "MARGINAL TIETE",
          reference: "PTE DO LIMAO",
          district: "Sé",
          direction,
        },
        streets,
      );
      expect(found).toMatchObject({
        precision: "street",
        lines: [expect.anything(), expect.anything()],
      });
    },
  );
});

describe("placeFlood, along a street", () => {
  it.each([
    null,
    "",
    "2421",
    "673B",
    "ALTURA DO N. 1908",
    "PARQUE JARDIM HELENA",
  ])("marks the whole street when the reference is %p", (reference) => {
    // A street called after the number must not be taken for the reference.
    const streets = city(
      main,
      [
        "Rua 2421",
        [
          [1500, 0],
          [1500, 2000],
        ],
      ],
      [
        "Rua Altura do N 1908",
        [
          [1500, 0],
          [1500, 2000],
        ],
      ],
    );
    expect(place(streets, "R PRINCIPAL", reference).precision).toBe("street");
  });

  it("keeps only the part inside the district", () => {
    const streets = city([
      "Avenida Longa",
      [
        [4000, 500],
        [5000, 500],
        [9000, 500],
      ],
      [
        [9000, 500],
        [9500, 500],
      ],
    ]);
    expect(place(streets, "AV LONGA")).toEqual({
      precision: "street",
      lines: [[deg([4000, 500]), deg([5000, 500])]],
    });
  });

  it("keeps a street that runs along the border", () => {
    const along = (y: number) =>
      city([
        "Rua Principal",
        [
          [1000, y],
          [2000, y],
        ],
      ]);
    expect(place(along(-35), "R PRINCIPAL").precision).toBe("street");
    expect(place(along(-45), "R PRINCIPAL").precision).toBe("none");
  });

  it("cuts a piece where it leaves the district", () => {
    const streets = city([
      "Avenida Longa",
      [
        [4000, 500],
        [6000, 500],
      ],
    ]);
    const found = place(streets, "AV LONGA");
    if (found.precision !== "street") throw new Error(found.precision);
    expect(found.lines).toHaveLength(1);
    expect(found.lines[0]![1]![0]).toBeCloseTo(deg([5000, 500])[0], 4);
  });
});

describe("placeFlood, when it can't tell", () => {
  const twins = (gap: number): [string, ...number[][][]] => [
    "Rua Dupla",
    [
      [1000, 1000],
      [1200, 1000],
    ],
    [
      [1200 + gap, 1000],
      [1400 + gap, 1000],
    ],
  ];

  it("doesn't choose between two streets of the same name in the district", () => {
    expect(place(city(twins(510)), "R DUPLA")).toEqual({ precision: "none" });
    expect(place(city(twins(450)), "R DUPLA").precision).toBe("street");
  });

  it("lets the reference settle which one it is", () => {
    const streets = city(twins(2000), [
      "Rua Um",
      [
        [3300, 0],
        [3300, 2000],
      ],
    ]);
    expect(
      metresFrom(place(streets, "R DUPLA", "R UM"), 3300, 1000),
    ).toBeLessThan(3);
    expect(place(streets, "R DUPLA", "R OUTRA").precision).toBe("none");
  });

  it("tells whether it knows a district, however CGE writes it", () => {
    expect(knowsDistrict("SÉ", city())).toBe(true);
    expect(knowsDistrict("Vila Nova", city())).toBe(false);
  });

  it("gives none for a street or district it doesn't know", () => {
    const streets = city(main);
    expect(place(streets, "R OUTRA")).toEqual({ precision: "none" });
    expect(place(streets, "")).toEqual({ precision: "none" });
    expect(place(streets, "R PRINCIPAL", null, "Lapa")).toEqual({
      precision: "none",
    });
    expect(place(streets, "R PRINCIPAL", null, "Osasco")).toEqual({
      precision: "none",
    });
  });

  it("takes an avenue for a street only when no street has the name", () => {
    const avenue: [string, number[][]] = [
      "Avenida Principal",
      [
        [22_000, 1000],
        [23_000, 1000],
      ],
    ];
    expect(place(city(main), "AV PRINCIPAL").precision).toBe("street");
    expect(place(city(main, avenue), "AV PRINCIPAL").precision).toBe("none");
    expect(place(city(main), "PC PRINCIPAL").precision).toBe("none");
    // Nor when the name is short or misspelt as well.
    expect(place(city(["Rua Um", main[1]]), "AV UM").precision).toBe("none");
    expect(place(city(main), "AV PRINCIPALL").precision).toBe("none");
  });
});

describe("placeFlood, with misspelt names", () => {
  const line = [
    [1000, 1000],
    [2000, 1000],
  ];

  it("forgives one letter in a long name", () => {
    expect(
      place(city(["Rua Jerônimo Teles", line]), "R JERONIMO TELLES").precision,
    ).toBe("street");
    expect(place(city(["Rua Teles", line]), "R TELLES").precision).toBe("none");
  });

  it("doesn't choose between two candidates", () => {
    const streets = city(
      ["Rua Jerônimo Teles", line],
      [
        "Rua Jerônimo Tellez",
        [
          [22_000, 0],
          [22_000, 100],
        ],
      ],
    );
    expect(place(streets, "R JERONIMO TELLES").precision).toBe("none");
  });

  it("never forgives a different number", () => {
    const streets = city(["Rua Projetada 11", line]);
    expect(place(streets, "R PROJETADA 12").precision).toBe("none");
  });
});

describe("placeFlood, at a bridge", () => {
  const bridge = [
    [1500, 900],
    [1500, 1100],
  ];
  const reference = "PTE DO LIMAO-ADHEMAR F. DA SILVA";

  it.each([
    "Ponte do Limão",
    "Ponte Adhemar F. da Silva",
    "Ponte do Limão - Adhemar F. da Silva",
    "Viaduto do Limão",
  ])("finds %s by either half of the name", (name) => {
    const found = place(city(main, [name, bridge]), "R PRINCIPAL", reference);
    expect(metresFrom(found, 1500, 1000)).toBeLessThan(3);
  });

  it("finds a bridge named only in part, without a dash", () => {
    const streets = city(main, ["Ponte da Freguesia do Ó", bridge]);
    const found = place(
      streets,
      "R PRINCIPAL",
      "PTE FREGUESIA DO O P N RODRIGUES",
    );
    expect(found.precision).toBe("intersection");
  });

  it("finds a bridge by the second name of its street", () => {
    const streets = city(main, [
      ["Avenida Cruzeiro", "Ponte do Limão"],
      bridge,
    ]);
    expect(place(streets, "R PRINCIPAL", reference).precision).toBe(
      "intersection",
    );
  });

  it("never takes a street for a bridge", () => {
    for (const name of ["Rua do Limão", "Avenida Adhemar F. da Silva"]) {
      const streets = city(main, [name, bridge]);
      expect(place(streets, "R PRINCIPAL", reference).precision).toBe("street");
    }
  });
});

describe("placeFlood, on the real streets", () => {
  // From GeoSampa's street register or openstreetmap.org's search, looked up
  // by street name on 2026-12-23. `at` is where the two streets meet there,
  // `along` three points of the street.
  it.each(checked)(
    "$street, $reference in $district",
    async ({ street, reference, district, precision, at, along }) => {
      const found = placeFlood(
        { street, reference, district },
        await loadStreets(),
      );
      expect(found.precision).toBe(precision as Place["precision"]);
      const placed =
        found.precision === "intersection"
          ? [[found.at]]
          : found.precision === "street"
            ? found.lines
            : [];
      for (const point of along ?? [at]) {
        // The river's two banks are about 100 m apart.
        expect(metresToLines(point as number[], placed)).toBeLessThan(
          street.includes("MARGINAL") ? 40 : 100,
        );
      }
    },
  );

  it("puts a riverside flood on its own bank", async () => {
    // 2020-02-10. The central carriageway to Castelo Branco, at the bridge, in
    // GeoSampa's street register.
    const register = [-46.66667, -23.51457];
    const found = placeFlood(
      {
        street: "MARGINAL TIETE",
        reference: "PTE DO LIMAO-ADHEMAR F. DA SILVA",
        district: "Casa Verde",
        direction: "A SENNA/CASTELO B - CENTRAL",
      },
      await loadStreets(),
    );
    if (found.precision !== "intersection") throw new Error(found.precision);
    expect(metresToLines(register, [[found.at]])).toBeLessThan(40);
  });

  it("places most of a heavy day, quickly", async () => {
    const day = "2026-12-16";
    const page = new URL(`./fixtures/${day}.html`, import.meta.url);
    const floods = parseFloods(await Bun.file(page).text(), day);
    const streets = await loadStreets();
    const started = performance.now();
    const places = floods.map((flood) => placeFlood(flood, streets).precision);
    expect(performance.now() - started).toBeLessThan(1000);
    const count = (precision: string) =>
      places.filter((p) => p === precision).length;
    expect(count("intersection")).toBeGreaterThanOrEqual(65);
    expect(count("none")).toBeLessThanOrEqual(12);
  });
});

describe("onceLoaded", () => {
  it("loads once, but tries again after a failure", async () => {
    let calls = 0;
    const load = onceLoaded(async () => {
      calls++;
      if (calls === 1) throw new Error("unreadable");
      return calls;
    });
    await expect(load()).rejects.toThrow("unreadable");
    expect(await Promise.all([load(), load()])).toEqual([2, 2]);
    expect(await load()).toBe(2);
  });
});
