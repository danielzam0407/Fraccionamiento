import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import type { QueryCtx, MutationCtx } from "./_generated/server";
import { incidentStatus, incidentCategory, priority } from "./schema";
import {
  sessionQuery,
  sessionMutation,
  serviceQuery,
  serviceMutation,
  AccessError,
  type Principal,
} from "./lib/principal";
import { audit } from "./lib/audit";

/**
 * Incidentes: mantenimiento, seguridad, quejas. Es la tabla `tickets` de
 * taller-hailo, con una categoría propia del negocio y una casa opcional.
 */
type ReadCtx = QueryCtx & { principal: Principal };
type WriteCtx = MutationCtx & { principal: Principal };

const PAGE = 100;

function publicShape(incident: Doc<"incidents">) {
  return {
    _id: incident._id,
    openedAt: incident._creationTime,
    title: incident.title,
    detail: incident.detail ?? null,
    status: incident.status,
    priority: incident.priority,
    category: incident.category,
    createdBy: incident.createdBy,
    messageId: incident.messageId ?? null,
    houseId: incident.houseId ?? null,
    closedAt: incident.closedAt ?? null,
  };
}

const listSpec = {
  args: { status: v.optional(incidentStatus) },
  handler: async (
    ctx: ReadCtx,
    { status }: { status?: Doc<"incidents">["status"] },
  ) => {
    const orgId = ctx.principal.orgId;
    const incidents =
      status === undefined
        ? await ctx.db
            .query("incidents")
            .withIndex("by_org", (q) => q.eq("orgId", orgId))
            .order("desc")
            .take(PAGE)
        : await ctx.db
            .query("incidents")
            .withIndex("by_org_status", (q) =>
              q.eq("orgId", orgId).eq("status", status),
            )
            .order("desc")
            .take(PAGE);

    return incidents.map(publicShape);
  },
};

const createSpec = {
  args: {
    title: v.string(),
    detail: v.optional(v.string()),
    priority,
    category: incidentCategory,
    messageId: v.optional(v.id("messages")),
    houseId: v.optional(v.id("houses")),
  },
  handler: async (
    ctx: WriteCtx,
    args: {
      title: string;
      detail?: string;
      priority: Doc<"incidents">["priority"];
      category: Doc<"incidents">["category"];
      messageId?: Id<"messages">;
      houseId?: Id<"houses">;
    },
  ) => {
    const title = args.title.trim();
    if (title.length === 0) throw new AccessError("El incidente necesita título.");
    if (title.length > 200) {
      throw new AccessError("El título es una línea, no un párrafo.");
    }

    // Si viene ligado a un mensaje, el mensaje tiene que ser de este espacio.
    if (args.messageId !== undefined) {
      const message = await ctx.db.get(args.messageId);
      if (message === null || message.orgId !== ctx.principal.orgId) {
        throw new AccessError("Ese mensaje no existe en este espacio.");
      }
    }
    if (args.houseId !== undefined) {
      const house = await ctx.db.get(args.houseId);
      if (house === null || house.orgId !== ctx.principal.orgId) {
        throw new AccessError("Esa casa no existe en este espacio.");
      }
    }

    const incidentId = await ctx.db.insert("incidents", {
      orgId: ctx.principal.orgId,
      title,
      detail: args.detail?.trim() || undefined,
      status: "pending",
      priority: args.priority,
      category: args.category,
      createdBy: ctx.principal.actor,
      messageId: args.messageId,
      houseId: args.houseId,
    });

    await audit(ctx, ctx.principal, {
      action: "incident.create",
      target: incidentId,
      detail: `${args.category} · ${args.priority} · ${title}`,
    });

    return { incidentId };
  },
};

const setStatusSpec = {
  args: { incidentId: v.id("incidents"), status: incidentStatus },
  handler: async (
    ctx: WriteCtx,
    {
      incidentId,
      status,
    }: { incidentId: Id<"incidents">; status: Doc<"incidents">["status"] },
  ) => {
    const incident = await ctx.db.get(incidentId);
    if (incident === null || incident.orgId !== ctx.principal.orgId) {
      throw new AccessError("Ese incidente no existe en este espacio.");
    }
    if (incident.status === status) return;

    await ctx.db.patch(incidentId, {
      status,
      closedAt: status === "done" ? Date.now() : undefined,
    });
    await audit(ctx, ctx.principal, {
      action: "incident.status",
      target: incidentId,
      detail: `${incident.status} → ${status}`,
    });
  },
};

export const list = sessionQuery(listSpec);
export const create = sessionMutation(createSpec);
export const setStatus = sessionMutation(setStatusSpec);

export const listForService = serviceQuery({ ...listSpec, scope: "incidents:read" });
export const createForService = serviceMutation({
  ...createSpec,
  scope: "incidents:write",
});
export const setStatusForService = serviceMutation({
  ...setStatusSpec,
  scope: "incidents:write",
});

/**
 * Borrar sí es cosa de una persona.
 *
 * El agente puede abrir incidentes y moverlos de estado —eso es operar—, pero
 * no puede hacer desaparecer el rastro de algo que pasó. Es la clase de límite
 * que un fraccionamiento pide antes de dejar que un agente le toque la
 * bitácora de seguridad.
 */
export const remove = sessionMutation({
  args: { incidentId: v.id("incidents") },
  handler: async (ctx, { incidentId }) => {
    const incident = await ctx.db.get(incidentId);
    if (incident === null || incident.orgId !== ctx.principal.orgId) {
      throw new AccessError("Ese incidente no existe en este espacio.");
    }

    await ctx.db.delete(incidentId);
    await audit(ctx, ctx.principal, {
      action: "incident.delete",
      target: incidentId,
      detail: incident.title,
    });
  },
});
