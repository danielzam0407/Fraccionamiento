import { v } from "convex/values";
import { sessionQuery, sessionMutation } from "./lib/principal";

/**
 * El hilo del chat con el agente.
 *
 * Está partido por espacio **y** por persona: dos compañeros de la
 * administración no se leen la conversación uno al otro, aunque compartan los
 * residentes y los incidentes.
 */

/**
 * Cuántos turnos se le vuelven a mandar al modelo en cada mensaje.
 *
 * Sin tope, la conversación crece sin parar: el turno 100 paga por los 99
 * anteriores y tarde o temprano no cabe en la ventana de contexto. Es el error
 * de costo más caro y más silencioso que hay en un chat con memoria.
 */
export const HISTORY_LIMIT = 40;

export const history = sessionQuery({
  args: {},
  handler: async (ctx) => {
    const recent = await ctx.db
      .query("chatMessages")
      .withIndex("by_org_user", (q) =>
        q.eq("orgId", ctx.principal.orgId).eq("userId", ctx.principal.actor.id),
      )
      .order("desc")
      .take(HISTORY_LIMIT);

    // take() los trae del más nuevo al más viejo; una conversación se lee al revés.
    return recent.reverse().map((message) => ({
      _id: message._id,
      role: message.role,
      body: message.body,
      toolCalls: message.toolCalls ?? [],
      costUsd: message.costUsd ?? null,
      at: message._creationTime,
    }));
  },
});

export const append = sessionMutation({
  args: {
    role: v.union(v.literal("user"), v.literal("assistant")),
    body: v.string(),
    toolCalls: v.optional(
      v.array(
        v.object({ name: v.string(), summary: v.string(), ok: v.boolean() }),
      ),
    ),
    costUsd: v.optional(v.number()),
  },
  handler: async (ctx, args) =>
    ctx.db.insert("chatMessages", {
      orgId: ctx.principal.orgId,
      userId: ctx.principal.actor.id,
      role: args.role,
      body: args.body,
      toolCalls: args.toolCalls,
      costUsd: args.costUsd,
    }),
});

export const clear = sessionMutation({
  args: {},
  handler: async (ctx) => {
    const previous = await ctx.db
      .query("chatMessages")
      .withIndex("by_org_user", (q) =>
        q.eq("orgId", ctx.principal.orgId).eq("userId", ctx.principal.actor.id),
      )
      .collect();

    await Promise.all(previous.map((message) => ctx.db.delete(message._id)));
  },
});
