import { v } from "convex/values";
import { internalQuery, internalMutation } from "./_generated/server";
import type { Doc, Id } from "./_generated/dataModel";
import type { QueryCtx, MutationCtx } from "./_generated/server";
import { channel, category, messageStatus, actor as actorValidator } from "./schema";
import {
  sessionQuery,
  sessionMutation,
  serviceQuery,
  serviceMutation,
  AccessError,
  type Principal,
} from "./lib/principal";
import { audit } from "./lib/audit";

type ReadCtx = QueryCtx & { principal: Principal };
type WriteCtx = MutationCtx & { principal: Principal };

const PAGE = 50;

function publicShape(message: Doc<"messages">) {
  return {
    _id: message._id,
    receivedAt: message._creationTime,
    channel: message.channel,
    sender: message.sender,
    body: message.body,
    status: message.status,
    category: message.category ?? null,
    reason: message.reason ?? null,
    suggestedReply: message.suggestedReply ?? null,
    classifiedBy: message.classifiedBy ?? null,
    reply: message.reply ?? null,
    answeredBy: message.answeredBy ?? null,
    classifyError: message.classifyError ?? null,
    residentId: message.residentId ?? null,
  };
}

const listSpec = {
  args: { status: v.optional(messageStatus) },
  handler: async (
    ctx: ReadCtx,
    { status }: { status?: Doc<"messages">["status"] },
  ) => {
    const orgId = ctx.principal.orgId;
    const messages =
      status === undefined
        ? await ctx.db
            .query("messages")
            .withIndex("by_org", (q) => q.eq("orgId", orgId))
            .order("desc")
            .take(PAGE)
        : await ctx.db
            .query("messages")
            .withIndex("by_org_status", (q) =>
              q.eq("orgId", orgId).eq("status", status),
            )
            .order("desc")
            .take(PAGE);

    return messages.map(publicShape);
  },
};

const getSpec = {
  args: { messageId: v.id("messages") },
  handler: async (ctx: ReadCtx, { messageId }: { messageId: Id<"messages"> }) => {
    const message = await ctx.db.get(messageId);
    // Sin la comparación de orgId, cualquiera con un id ajeno lee el mensaje de
    // otro fraccionamiento. Los ids de Convex no son secretos.
    if (message === null || message.orgId !== ctx.principal.orgId) return null;
    return publicShape(message);
  },
};

const listNewSpec = {
  args: {},
  handler: async (ctx: ReadCtx) => {
    const messages = await ctx.db
      .query("messages")
      .withIndex("by_org_status", (q) =>
        q.eq("orgId", ctx.principal.orgId).eq("status", "new"),
      )
      .order("desc")
      .take(PAGE);
    return messages.map(publicShape);
  },
};

const answerSpec = {
  args: { messageId: v.id("messages"), reply: v.string() },
  handler: async (
    ctx: WriteCtx,
    { messageId, reply }: { messageId: Id<"messages">; reply: string },
  ) => {
    const message = await ctx.db.get(messageId);
    if (message === null || message.orgId !== ctx.principal.orgId) {
      throw new AccessError("Ese mensaje no existe en este espacio.");
    }
    const clean = reply.trim();
    if (clean.length === 0) throw new AccessError("La respuesta viene vacía.");
    if (message.status === "answered") {
      return { alreadyAnswered: true as const };
    }

    await ctx.db.patch(messageId, {
      reply: clean,
      status: "answered",
      answeredBy: ctx.principal.actor,
      answeredAt: Date.now(),
    });
    await audit(ctx, ctx.principal, {
      action: "message.answer",
      target: messageId,
      detail: clean,
    });

    return { alreadyAnswered: false as const };
  },
};

const archiveSpec = {
  args: { messageId: v.id("messages") },
  handler: async (ctx: WriteCtx, { messageId }: { messageId: Id<"messages"> }) => {
    const message = await ctx.db.get(messageId);
    if (message === null || message.orgId !== ctx.principal.orgId) {
      throw new AccessError("Ese mensaje no existe en este espacio.");
    }
    // Archivar, no borrar. Un mensaje de un residente es evidencia; el día que
    // alguien reclama, «se borró» no es una respuesta.
    await ctx.db.patch(messageId, { status: "archived" });
    await audit(ctx, ctx.principal, {
      action: "message.archive",
      target: messageId,
    });
  },
};

/** El resumen de la bandeja. Es lo que abre el agente cuando pregunta «¿cómo vamos?». */
const statsSpec = {
  args: {},
  handler: async (ctx: ReadCtx) => {
    const orgId = ctx.principal.orgId;
    const counts = await Promise.all(
      (["new", "classified", "answered"] as const).map(async (status) => {
        const rows = await ctx.db
          .query("messages")
          .withIndex("by_org_status", (q) =>
            q.eq("orgId", orgId).eq("status", status),
          )
          .take(200);
        return [status, rows.length] as const;
      }),
    );

    return Object.fromEntries(counts) as Record<
      "new" | "classified" | "answered",
      number
    >;
  },
};

export const list = sessionQuery(listSpec);
export const get = sessionQuery(getSpec);
export const listNew = sessionQuery(listNewSpec);
export const stats = sessionQuery(statsSpec);
export const answer = sessionMutation(answerSpec);
export const archive = sessionMutation(archiveSpec);

export const listForService = serviceQuery({
  ...listSpec,
  scope: "messages:read",
});
export const getForService = serviceQuery({ ...getSpec, scope: "messages:read" });
export const listNewForService = serviceQuery({
  ...listNewSpec,
  scope: "messages:read",
});
export const statsForService = serviceQuery({
  ...statsSpec,
  scope: "messages:read",
});
export const answerForService = serviceMutation({
  ...answerSpec,
  scope: "messages:write",
});

// --- Internas: el webhook y el clasificador -------------------------------

/**
 * Recibe un mensaje una sola vez.
 *
 * Dos llamadas con el mismo `eventId` dejan un solo mensaje. Es lo que hace que
 * un reintento del proveedor no le mande dos respuestas al mismo residente, y
 * todos los proveedores reintentan.
 *
 * La comprobación y la inserción van en la misma mutation, o sea en la misma
 * transacción: dos reintentos simultáneos no pueden colarse los dos.
 */
export const receiveOnce = internalMutation({
  args: {
    orgId: v.string(),
    eventId: v.string(),
    channel,
    sender: v.string(),
    body: v.string(),
  },
  handler: async (ctx, { orgId, eventId, ...message }) => {
    const seen = await ctx.db
      .query("webhookEvents")
      .withIndex("by_org_event", (q) =>
        q.eq("orgId", orgId).eq("eventId", eventId),
      )
      .unique();

    if (seen !== null) {
      return { messageId: seen.messageId ?? null, duplicate: true as const };
    }

    const messageId = await ctx.db.insert("messages", {
      orgId,
      ...message,
      status: "new",
    });
    await ctx.db.insert("webhookEvents", { orgId, eventId, messageId });

    return { messageId, duplicate: false as const };
  },
});

export const byIdInternal = internalQuery({
  args: { messageId: v.id("messages") },
  handler: async (ctx, { messageId }) => ctx.db.get(messageId),
});

export const applyClassification = internalMutation({
  args: {
    messageId: v.id("messages"),
    category,
    reason: v.string(),
    suggestedReply: v.string(),
    confidence: v.number(),
    lowConfidence: v.boolean(),
    source: v.union(v.literal("model"), v.literal("rules")),
    /** Por qué no lo hizo el modelo, cuando lo hicieron las reglas. */
    fallbackReason: v.optional(v.string()),
    by: actorValidator,
  },
  handler: async (ctx, args) => {
    const message = await ctx.db.get(args.messageId);
    if (message === null) return;

    await ctx.db.patch(args.messageId, {
      category: args.category,
      reason: args.lowConfidence
        ? `${args.reason} (confianza ${Math.round(args.confidence * 100)}% — lo revisa una persona)`
        : args.reason,
      suggestedReply: args.suggestedReply,
      classifiedBy: args.source,
      classifiedAt: Date.now(),
      // Si clasificaron las reglas, el motivo por el que no lo hizo el modelo se
      // queda escrito: es lo que hay que arreglar, y esconderlo hace que nadie
      // lo arregle.
      classifyError: args.fallbackReason,
      // Con poca confianza el mensaje se queda en "new": es mejor que alguien lo
      // vea a que se archive mal. Una queja de seguridad clasificada como spam
      // cuesta la confianza de un fraccionamiento entero.
      status: args.lowConfidence ? "new" : "classified",
    });

    await audit(
      ctx,
      { orgId: message.orgId, actor: args.by, scopes: "all" },
      {
        action: args.source === "model" ? "message.classify" : "message.triage",
        target: args.messageId,
        detail: `${args.category} · ${Math.round(args.confidence * 100)}%`,
      },
    );
  },
});

export const recordClassifyFailure = internalMutation({
  args: { messageId: v.id("messages"), error: v.string() },
  handler: async (ctx, { messageId, error }) => {
    const message = await ctx.db.get(messageId);
    if (message === null) return;

    await ctx.db.patch(messageId, {
      classifyAttempts: (message.classifyAttempts ?? 0) + 1,
      classifyError: error.slice(0, 300),
    });
  },
});
