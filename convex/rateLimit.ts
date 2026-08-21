import { v } from "convex/values";
import { internalMutation, type MutationCtx } from "./_generated/server";
import {
  sessionMutation,
  serviceMutation,
  type Principal,
} from "./lib/principal";

type WriteCtx = MutationCtx & { principal: Principal };

/**
 * Cubeta de fichas (token bucket).
 *
 * Va en una mutation de Convex a propósito: las mutations son transaccionales,
 * así que leer-y-descontar es atómico. El mismo contador en memoria del proceso
 * de Next deja pasar las dos peticiones que llegan al mismo tiempo, y encima se
 * reinicia en cada despliegue y no se comparte entre regiones.
 *
 * Cubeta y no ventana fija: con ventana fija, el límite de 20 por 5 minutos deja
 * pasar 40 seguidas si caen a caballo entre dos ventanas. La cubeta se rellena
 * de forma continua, así que el tope se respeta en cualquier tramo que se mida.
 */
export type RateVerdict = {
  allowed: boolean;
  remaining: number;
  retryAfterMs: number;
};

const consumeSpec = {
  args: {
    /** Qué se está limitando: "agent", "classify", "mcp". */
    bucket: v.string(),
    /** Cuántas caben de golpe (la ráfaga que se tolera). */
    capacity: v.number(),
    /** Cuántas se reponen por minuto (el ritmo sostenido). */
    refillPerMinute: v.number(),
  },
  handler: async (
    ctx: WriteCtx,
    args: { bucket: string; capacity: number; refillPerMinute: number },
  ): Promise<RateVerdict> => {
    // La llave la arma el servidor con el `orgId` del principal, no el que
    // llama: si viniera de afuera, cualquiera podría gastarse la cubeta de otro.
    const key = `${ctx.principal.orgId}:${args.bucket}:${ctx.principal.actor.id}`;
    const now = Date.now();
    const refillPerMs = args.refillPerMinute / 60_000;

    const existing = await ctx.db
      .query("rateLimits")
      .withIndex("by_key", (q) => q.eq("key", key))
      .unique();

    if (existing === null) {
      await ctx.db.insert("rateLimits", {
        key,
        tokens: args.capacity - 1,
        updatedAt: now,
      });
      return { allowed: true, remaining: args.capacity - 1, retryAfterMs: 0 };
    }

    const elapsed = Math.max(0, now - existing.updatedAt);
    const tokens = Math.min(
      args.capacity,
      existing.tokens + elapsed * refillPerMs,
    );

    if (tokens < 1) {
      return {
        allowed: false,
        remaining: 0,
        retryAfterMs: Math.ceil((1 - tokens) / refillPerMs),
      };
    }

    await ctx.db.patch(existing._id, { tokens: tokens - 1, updatedAt: now });
    return {
      allowed: true,
      remaining: Math.floor(tokens - 1),
      retryAfterMs: 0,
    };
  },
};

export const consume = sessionMutation(consumeSpec);
export const consumeForService = serviceMutation(consumeSpec);

/**
 * La misma cubeta, para las funciones que ya saben de quién es y corren dentro
 * de Convex (una action llamando a una mutation).
 */
export const consumeInternal = internalMutation({
  args: {
    orgId: v.string(),
    actorId: v.string(),
    bucket: v.string(),
    capacity: v.number(),
    refillPerMinute: v.number(),
  },
  handler: async (ctx, args): Promise<RateVerdict> =>
    consumeSpec.handler(
      {
        ...ctx,
        principal: {
          orgId: args.orgId,
          actor: { kind: "system", id: args.actorId, label: "sistema" },
          scopes: "all",
        },
      },
      args,
    ),
});
