import { z } from "zod";
import {
  brasiliaTime,
  metroOnly,
  type ParsedWarning,
  plain,
  severityOf,
} from "./parsed";

export const INMET_URL = "https://apiprevmet3.inmet.gov.br/avisos/ativos";

/** Unrelated to rain. Any other event is shown, even one we don't know. */
const HIDDEN_EVENTS = new Set(
  [
    "Onda de Calor",
    "Onda de Frio",
    "Baixa Umidade",
    "Declínio de Temperatura",
    "Geada",
  ].map(plain),
);

const SEVERITIES = {
  "perigo potencial": 1,
  perigo: 2,
  "grande perigo": 3,
} as const;

// The `data_*` fields end in a misleading Z; `inicio` and `fim` are the ones
// to read.
const time = z.string().transform((text, ctx) => {
  const at = brasiliaTime(text);
  if (at) return at;
  ctx.addIssue({ code: "custom", message: "unreadable time" });
  return z.NEVER;
});

const WarningSchema = z.object({
  id_aviso: z.number(),
  id_sequencia: z.number(),
  descricao: z.string().min(1),
  severidade: z.string().min(1),
  encerrado: z.boolean(),
  geocodes: z
    .string()
    .regex(/^(\d{7}(\s*,\s*\d{7})*)?$/)
    .transform((codes) => codes.split(",").map((code) => code.trim())),
  inicio: time,
  fim: time,
  riscos: z.array(z.string()).catch([]),
});
type RawWarning = z.infer<typeof WarningSchema>;

const ResponseSchema = z.object({
  hoje: z.array(WarningSchema),
  futuro: z.array(WarningSchema),
});

/**
 * INMET's warnings for the metro area. Throws if any warning is unreadable:
 * skipping it could hide a real one.
 */
export function parseInmet(raw: unknown): ParsedWarning[] {
  const { hoje, futuro } = ResponseSchema.parse(raw);
  // Merged before filtering, so a closed warning doesn't fall back to an
  // older version.
  const newest = new Map<number, RawWarning>();
  for (const w of [...hoje, ...futuro]) {
    const seen = newest.get(w.id_aviso);
    if (!seen || w.id_sequencia > seen.id_sequencia) newest.set(w.id_aviso, w);
  }
  return [...newest.values()].flatMap((w) => {
    const cities = metroOnly(w.geocodes);
    if (
      w.encerrado ||
      cities.length === 0 ||
      HIDDEN_EVENTS.has(plain(w.descricao))
    )
      return [];
    return {
      id: `inmet:${w.id_aviso}`,
      source: "inmet" as const,
      event: w.descricao.trim(),
      severity: severityOf(w.severidade, SEVERITIES),
      severityLabel: w.severidade.trim(),
      cities,
      startsAt: w.inicio,
      endsAt: w.fim,
      risks: w.riscos.map((risk) => risk.trim()).filter(Boolean),
    };
  });
}
