import type { MutationCtx } from "../_generated/server";
import type { Principal } from "./principal";

/**
 * El rastro de quién hizo qué.
 *
 * Se escribe en la misma transacción que el cambio: o quedan los dos, o no queda
 * ninguno. Una bitácora que se escribe "después, aparte" es una bitácora con
 * huecos justo en los momentos raros, que son los únicos que a alguien le
 * importa reconstruir.
 *
 * Es lo primero que pregunta un fraccionamiento cuando se entera de que un
 * agente puede tocar sus datos, y la razón por la que se le puede contestar
 * que sí.
 */
export async function audit(
  ctx: MutationCtx,
  principal: Principal,
  entry: {
    action: string;
    target?: string;
    detail?: string;
    ok?: boolean;
  },
): Promise<void> {
  await ctx.db.insert("auditLog", {
    orgId: principal.orgId,
    actor: principal.actor,
    action: entry.action,
    target: entry.target,
    detail: entry.detail?.slice(0, 500),
    ok: entry.ok ?? true,
  });
}
