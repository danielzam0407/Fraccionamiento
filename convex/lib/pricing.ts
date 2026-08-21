/**
 * Cuánto cuesta cada llamada al modelo.
 *
 * Vive dentro de `convex/` a propósito: lo usan los dos lados —el agente que
 * corre en Next y el clasificador que corre en Convex— y una tabla de precios
 * duplicada es una tabla de precios que se desincroniza.
 *
 * Precios en USD por millón de tokens, al corte de agosto de 2026 (guía de
 * stack de HAILO). **Esto se mueve cada pocas semanas y el de Flash es
 * promocional hasta el 31 de diciembre de 2026** —después se duplica—: antes de
 * meterlo en una cotización, ábrele la documentación oficial
 * (ai.google.dev/gemini-api/docs/pricing). Aquí sirve para una sola cosa, que
 * es que el costo se vea en pantalla mientras se gasta y no en la factura a fin
 * de mes.
 */
export type Rate = { input: number; output: number };

export const RATES: Record<string, Rate> = {
  "gemini-3.7-flash": { input: 0.75, output: 3.75 },
  "gemini-3.1-pro": { input: 2, output: 12 },
};

const PER_MILLION = 1_000_000;

/**
 * El `usageMetadata` que devuelve la API de Gemini, en lo que nos importa de él.
 */
export type RawUsage = {
  promptTokenCount?: number | null;
  candidatesTokenCount?: number | null;
} | null | undefined;

export type UsageBreakdown = {
  inputTokens: number;
  outputTokens: number;
  cacheReadTokens: number;
  cacheWriteTokens: number;
  costUsd: number;
};

export const EMPTY_USAGE: UsageBreakdown = {
  inputTokens: 0,
  outputTokens: 0,
  cacheReadTokens: 0,
  cacheWriteTokens: 0,
  costUsd: 0,
};

/**
 * Convierte el usage de la API en tokens y pesos.
 *
 * Simplificación a propósito: el caché de contexto de Gemini es un mecanismo
 * distinto al de Anthropic —recursos de caché explícitos
 * (`cachedContents`), no un prefijo que se cachea solo— y esta versión no lo
 * implementa. `cacheReadTokens` y `cacheWriteTokens` se quedan en 0; está
 * anotado en OPERACION.md como pendiente, no escondido.
 */
export function priceUsage(model: string, usage: RawUsage): UsageBreakdown {
  const inputTokens = usage?.promptTokenCount ?? 0;
  const outputTokens = usage?.candidatesTokenCount ?? 0;

  const rate = rateFor(model);
  const costUsd =
    rate === undefined
      ? 0
      : (inputTokens * rate.input + outputTokens * rate.output) / PER_MILLION;

  return {
    inputTokens,
    outputTokens,
    cacheReadTokens: 0,
    cacheWriteTokens: 0,
    costUsd,
  };
}

/**
 * El precio de un modelo, tolerando el sufijo de versión.
 *
 * Un modelo que de plano no esté en la tabla devuelve `undefined`: la llamada
 * no se rompe, cuesta 0, y en pantalla se ve el hueco. Un producto que se cae
 * porque salió un modelo nuevo es peor que uno que no sabe su precio.
 */
export function rateFor(model: string): Rate | undefined {
  const exact = RATES[model];
  if (exact !== undefined) return exact;

  const alias = Object.keys(RATES).find((known) => model.startsWith(known));
  return alias === undefined ? undefined : RATES[alias];
}

/** Suma los usage de varias vueltas de herramientas en un solo turno. */
export function addUsage(a: UsageBreakdown, b: UsageBreakdown): UsageBreakdown {
  return {
    inputTokens: a.inputTokens + b.inputTokens,
    outputTokens: a.outputTokens + b.outputTokens,
    cacheReadTokens: a.cacheReadTokens + b.cacheReadTokens,
    cacheWriteTokens: a.cacheWriteTokens + b.cacheWriteTokens,
    costUsd: a.costUsd + b.costUsd,
  };
}
