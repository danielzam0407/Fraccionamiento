import type { QueryCtx, MutationCtx } from "../_generated/server";
import { monthKey, dayKey } from "./ids";
import type { UsageBreakdown } from "./pricing";

/**
 * El guardián del gasto.
 *
 * Un agente sin tope es una tarjeta de crédito con un bucle encima. El límite
 * no se pone "cuando ya nos pasó": se revisa antes de cada llamada al modelo, y
 * la revisión tiene que ser barata o alguien la va a quitar el día que estorbe.
 *
 * Por eso hay dos tablas: `usage` guarda el detalle (una fila por llamada, para
 * cuando haya que explicar la factura) y `usageRollups` guarda el acumulado del
 * mes (una fila, para poder preguntar "¿cuánto llevamos?" en una lectura).
 */
export const DEFAULT_MONTHLY_BUDGET_USD = 25;

/** A partir de aquí se avisa en pantalla, aunque todavía deje pasar. */
export const WARN_AT = 0.8;

export type BudgetState = {
  month: string;
  spentUsd: number;
  limitUsd: number;
  remainingUsd: number;
  /** Porcentaje gastado, de 0 a 1 (o más, si el último turno se pasó). */
  used: number;
  exhausted: boolean;
  warning: boolean;
};

export async function budgetState(
  ctx: QueryCtx,
  orgId: string,
  limitUsd: number,
  now: number,
): Promise<BudgetState> {
  const month = monthKey(now);
  const rollup = await ctx.db
    .query("usageRollups")
    .withIndex("by_org_month", (q) => q.eq("orgId", orgId).eq("month", month))
    .unique();

  const spentUsd = rollup?.costUsd ?? 0;
  const used = limitUsd <= 0 ? 1 : spentUsd / limitUsd;

  return {
    month,
    spentUsd,
    limitUsd,
    remainingUsd: Math.max(0, limitUsd - spentUsd),
    used,
    exhausted: spentUsd >= limitUsd,
    warning: used >= WARN_AT,
  };
}

/**
 * Anota una llamada al modelo: el detalle y el acumulado, en la misma
 * transacción.
 *
 * Se cobra *después* de la llamada, no antes, porque hasta que la API no
 * contesta no se sabe cuántos tokens costó. El tope, entonces, se puede pasar
 * por lo que gaste un último turno; el margen de un turno es aceptable y la
 * alternativa —estimar antes y cobrar de más— hace que nadie confíe en el
 * número.
 */
export async function recordUsage(
  ctx: MutationCtx,
  entry: {
    orgId: string;
    userId: string;
    kind: "agent" | "classifier" | "voice";
    model: string;
    usage: UsageBreakdown;
    now: number;
  },
): Promise<void> {
  await ctx.db.insert("usage", {
    orgId: entry.orgId,
    userId: entry.userId,
    kind: entry.kind,
    model: entry.model,
    inputTokens: entry.usage.inputTokens,
    outputTokens: entry.usage.outputTokens,
    cacheReadTokens: entry.usage.cacheReadTokens,
    cacheWriteTokens: entry.usage.cacheWriteTokens,
    costUsd: entry.usage.costUsd,
    day: dayKey(entry.now),
  });

  const month = monthKey(entry.now);
  const rollup = await ctx.db
    .query("usageRollups")
    .withIndex("by_org_month", (q) =>
      q.eq("orgId", entry.orgId).eq("month", month),
    )
    .unique();

  if (rollup === null) {
    await ctx.db.insert("usageRollups", {
      orgId: entry.orgId,
      month,
      calls: 1,
      inputTokens: entry.usage.inputTokens,
      outputTokens: entry.usage.outputTokens,
      costUsd: entry.usage.costUsd,
    });
    return;
  }

  await ctx.db.patch(rollup._id, {
    calls: rollup.calls + 1,
    inputTokens: rollup.inputTokens + entry.usage.inputTokens,
    outputTokens: rollup.outputTokens + entry.usage.outputTokens,
    costUsd: rollup.costUsd + entry.usage.costUsd,
  });
}
