import { sessionQuery } from "./lib/principal";

/**
 * La bitácora, para leerla.
 *
 * Se escribe desde `lib/audit.ts` en la misma transacción que el cambio; aquí
 * nada más se lee. No hay función para borrar una entrada, y eso es a propósito:
 * una bitácora que se puede editar no sirve de bitácora.
 */
export const recent = sessionQuery({
  args: {},
  handler: async (ctx) => {
    const rows = await ctx.db
      .query("auditLog")
      .withIndex("by_org", (q) => q.eq("orgId", ctx.principal.orgId))
      .order("desc")
      .take(100);

    return rows.map((row) => ({
      _id: row._id,
      at: row._creationTime,
      actor: row.actor,
      action: row.action,
      target: row.target ?? null,
      detail: row.detail ?? null,
      ok: row.ok,
    }));
  },
});
