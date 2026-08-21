import { v } from "convex/values";
import { internalMutation, internalQuery } from "./_generated/server";
import { sessionQuery, sessionMutation } from "./lib/principal";
import { recordUsage, budgetState, DEFAULT_MONTHLY_BUDGET_USD } from "./lib/budget";
import { monthKey } from "./lib/ids";

/**
 * Lo que se gastó, con nombre y fecha.
 *
 * No es telemetría: es la respuesta a «¿cuánto nos costó este fraccionamiento
 * el mes pasado?» sin adivinar, y el número que hace que el módulo de IA se
 * pueda cotizar como add-on en vez de venderse a ciegas (ver docs/PRD.md,
 * sección 6).
 */

const usageArgs = {
  kind: v.union(v.literal("agent"), v.literal("classifier"), v.literal("voice")),
  model: v.string(),
  inputTokens: v.number(),
  outputTokens: v.number(),
  cacheReadTokens: v.number(),
  cacheWriteTokens: v.number(),
  costUsd: v.number(),
};

/** Lo llama el agente de la app, que sí tiene sesión de quien lo está usando. */
export const record = sessionMutation({
  args: usageArgs,
  handler: async (ctx, args) => {
    await recordUsage(ctx, {
      orgId: ctx.principal.orgId,
      userId: ctx.principal.actor.id,
      kind: args.kind,
      model: args.model,
      usage: args,
      now: Date.now(),
    });
  },
});

/** Lo llama el clasificador programado, que corre sin nadie enfrente. */
export const recordInternal = internalMutation({
  args: { orgId: v.string(), userId: v.string(), ...usageArgs },
  handler: async (ctx, args) => {
    await recordUsage(ctx, {
      orgId: args.orgId,
      userId: args.userId,
      kind: args.kind,
      model: args.model,
      usage: args,
      now: Date.now(),
    });
  },
});

/**
 * El resumen del mes en curso.
 *
 * Se lee del acumulado, no sumando la tabla de detalle: la pantalla del chat lo
 * pide en cada render y una consulta cara ahí es una consulta que alguien
 * termina quitando.
 */
export const summary = sessionQuery({
  args: {},
  handler: async (ctx) => {
    const orgId = ctx.principal.orgId;
    const workspace = await ctx.db
      .query("workspaces")
      .withIndex("by_org", (q) => q.eq("orgId", orgId))
      .unique();

    const limit = workspace?.monthlyBudgetUsd ?? DEFAULT_MONTHLY_BUDGET_USD;
    const month = monthKey(Date.now());
    const rollup = await ctx.db
      .query("usageRollups")
      .withIndex("by_org_month", (q) => q.eq("orgId", orgId).eq("month", month))
      .unique();

    return {
      calls: rollup?.calls ?? 0,
      inputTokens: rollup?.inputTokens ?? 0,
      outputTokens: rollup?.outputTokens ?? 0,
      budget: await budgetState(ctx, orgId, limit, Date.now()),
    };
  },
});

/**
 * El mismo estado del presupuesto, para las funciones que corren sin nadie
 * enfrente (el clasificador programado). Se lee antes de cada llamada al modelo.
 */
export const budgetFor = internalQuery({
  args: { orgId: v.string() },
  handler: async (ctx, { orgId }) => {
    const workspace = await ctx.db
      .query("workspaces")
      .withIndex("by_org", (q) => q.eq("orgId", orgId))
      .unique();

    return budgetState(
      ctx,
      orgId,
      workspace?.monthlyBudgetUsd ?? DEFAULT_MONTHLY_BUDGET_USD,
      Date.now(),
    );
  },
});

/** El detalle de los últimos días, para la pantalla de Ajustes. */
export const recent = sessionQuery({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db
      .query("usage")
      .withIndex("by_org", (q) => q.eq("orgId", ctx.principal.orgId))
      .order("desc")
      .take(200);

    const byDay = new Map<string, { day: string; calls: number; costUsd: number }>();
    for (const row of rows) {
      const bucket = byDay.get(row.day) ?? { day: row.day, calls: 0, costUsd: 0 };
      bucket.calls += 1;
      bucket.costUsd += row.costUsd;
      byDay.set(row.day, bucket);
    }

    return [...byDay.values()].sort((a, b) => b.day.localeCompare(a.day)).slice(0, 14);
  },
});
