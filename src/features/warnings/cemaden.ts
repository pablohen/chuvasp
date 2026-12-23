import { z } from "zod";
import {
  brasiliaTime,
  metroOnly,
  type ParsedWarning,
  severityOf,
} from "./parsed";

export const CEMADEN_URL = "https://painelalertas.cemaden.gov.br/wsAlertas2";

const MAX_AGE_MS = 3 * 3600_000;
const OPEN = 1;
const SEVERITIES = { moderado: 1, alto: 2, "muito alto": 3 } as const;

const ResponseSchema = z.object({
  atualizado: z.string(),
  alertas: z.array(
    z.object({
      cod_alerta: z.union([z.string().min(1), z.number()]).transform(String),
      codibge: z
        .union([z.string(), z.number()])
        .transform(String)
        .pipe(z.string().regex(/^\d{7}$/)),
      evento: z.string().min(1),
      nivel: z.string().min(1),
      status: z.number(),
      // In Brasília, unlike `atualizado`. Never worth losing an alert over.
      datahoracriacao: z.string().nullable().catch(null),
    }),
  ),
});

/** "23-12-2026 20:48:02 UTC"; NaN when it isn't. */
function updatedAtMs(text: string): number {
  const [, day, month, year, clock] =
    /^(\d{2})-(\d{2})-(\d{4}) (\d{2}:\d{2}:\d{2}) UTC$/.exec(text) ?? [];
  return Date.parse(`${year}-${month}-${day}T${clock}Z`);
}

/**
 * Cemaden's open alerts for the metro area. Usually there are none, so an
 * empty list counts only when the feed is fresh. Throws otherwise.
 */
export function parseCemaden(raw: unknown, now: Date): ParsedWarning[] {
  const { alertas, atualizado } = ResponseSchema.parse(raw);
  const age = Math.abs(now.getTime() - updatedAtMs(atualizado));
  // Written so that NaN fails too.
  if (!(age <= MAX_AGE_MS))
    throw new Error(`CEMADEN: feed updated at "${atualizado}"`);
  return alertas.flatMap((a) => {
    const cities = metroOnly([a.codibge]);
    if (a.status !== OPEN || cities.length === 0) return [];
    return {
      id: `cemaden:${a.cod_alerta}`,
      source: "cemaden" as const,
      // "Movimentos de Massa - Moderado"
      event: a.evento.split(" - ")[0]?.trim() || a.evento,
      severity: severityOf(a.nivel, SEVERITIES),
      severityLabel: a.nivel.trim(),
      cities,
      startsAt: brasiliaTime(a.datahoracriacao ?? ""),
      endsAt: null,
      risks: [],
    };
  });
}
