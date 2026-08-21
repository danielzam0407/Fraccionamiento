import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import type { QueryCtx, MutationCtx } from "./_generated/server";
import { visitStatus } from "./schema";
import {
  sessionQuery,
  sessionMutation,
  serviceQuery,
  serviceMutation,
  AccessError,
  type Principal,
} from "./lib/principal";
import { audit } from "./lib/audit";
import { requireHouse } from "./houses";
import { requireResident } from "./residents";
import { googleCalendarLink } from "./lib/calendar";

/**
 * La agenda de visitas — la parte del negocio que pidió conectarse a un
 * calendario.
 *
 * Dos capas, ninguna con OAuth:
 *
 *   1. Esta tabla, que `/visitas` lee en vivo: es el calendario que opera el
 *      fraccionamiento.
 *   2. `calendarLink`, calculado al agendar: un enlace de un clic para que quien
 *      recibe la visita —residente o guardia— la agregue a su propio Google
 *      Calendar. No hace falta ninguna llave para generarlo.
 *
 * Sincronización real por OAuth (un calendario compartido de la caseta que se
 * actualiza solo) queda como el siguiente paso, anotado en OPERACION.md.
 */
type ReadCtx = QueryCtx & { principal: Principal };
type WriteCtx = MutationCtx & { principal: Principal };

/** Cuánto puede durar una visita agendada. Evita un "hasta" antes que el "desde". */
const MAX_DURATION_MS = 24 * 60 * 60 * 1000;

function publicShape(visit: Doc<"visits">) {
  return {
    _id: visit._id,
    houseId: visit.houseId,
    residentId: visit.residentId ?? null,
    visitorName: visit.visitorName,
    visitorPhone: visit.visitorPhone ?? null,
    code: visit.code,
    scheduledStart: visit.scheduledStart,
    scheduledEnd: visit.scheduledEnd,
    status: visit.status,
    calendarLink: visit.calendarLink ?? null,
    notes: visit.notes ?? null,
    createdBy: visit.createdBy,
    checkedInAt: visit.checkedInAt ?? null,
    checkedOutAt: visit.checkedOutAt ?? null,
  };
}

const listSpec = {
  args: { status: v.optional(visitStatus) },
  handler: async (
    ctx: ReadCtx,
    { status }: { status?: Doc<"visits">["status"] },
  ) => {
    const orgId = ctx.principal.orgId;
    const visits =
      status === undefined
        ? await ctx.db
            .query("visits")
            .withIndex("by_org", (q) => q.eq("orgId", orgId))
            .order("desc")
            .take(200)
        : await ctx.db
            .query("visits")
            .withIndex("by_org_status", (q) =>
              q.eq("orgId", orgId).eq("status", status),
            )
            .order("desc")
            .take(200);

    return visits.map(publicShape);
  },
};

/**
 * La agenda entre dos instantes, para la vista de día/semana de `/visitas` y
 * para la herramienta `list_visits` del agente.
 *
 * Sin índice por `scheduledStart` a propósito: con el volumen de visitas de un
 * fraccionamiento (decenas al día, no miles) filtrar en memoria sobre `by_org`
 * es más simple que mantener un índice compuesto para una consulta que corre
 * pocas veces por minuto.
 */
const agendaSpec = {
  args: {
    from: v.number(),
    to: v.number(),
    status: v.optional(visitStatus),
  },
  handler: async (
    ctx: ReadCtx,
    { from, to, status }: { from: number; to: number; status?: Doc<"visits">["status"] },
  ) => {
    const visits = await ctx.db
      .query("visits")
      .withIndex("by_org", (q) => q.eq("orgId", ctx.principal.orgId))
      .order("desc")
      .take(500);

    const enVentana = visits
      .filter((visit) => visit.scheduledStart >= from && visit.scheduledStart < to)
      .filter((visit) => status === undefined || visit.status === status)
      .sort((a, b) => a.scheduledStart - b.scheduledStart);

    // Se enseña el domicilio junto con la visita para no obligar a la
    // pantalla a hacer una segunda consulta por cada tarjeta que pinta.
    return Promise.all(
      enVentana.map(async (visit) => ({
        ...publicShape(visit),
        houseAddress: (await ctx.db.get(visit.houseId))?.address ?? "casa eliminada",
      })),
    );
  },
};

const scheduleSpec = {
  args: {
    houseId: v.id("houses"),
    residentId: v.optional(v.id("residents")),
    visitorName: v.string(),
    visitorPhone: v.optional(v.string()),
    scheduledStart: v.number(),
    scheduledEnd: v.number(),
    notes: v.optional(v.string()),
  },
  handler: async (
    ctx: WriteCtx,
    args: {
      houseId: Id<"houses">;
      residentId?: Id<"residents">;
      visitorName: string;
      visitorPhone?: string;
      scheduledStart: number;
      scheduledEnd: number;
      notes?: string;
    },
  ) => {
    const visitorName = args.visitorName.trim();
    if (visitorName.length === 0) {
      throw new AccessError("La visita necesita el nombre de quien llega.");
    }
    if (args.scheduledEnd <= args.scheduledStart) {
      throw new AccessError("La hora de salida tiene que ser después de la de entrada.");
    }
    if (args.scheduledEnd - args.scheduledStart > MAX_DURATION_MS) {
      throw new AccessError("Una visita no puede durar más de 24 horas. Agenda otra para el día siguiente.");
    }

    const house = await requireHouse(ctx, args.houseId);
    if (args.residentId !== undefined) await requireResident(ctx, args.residentId);

    // El código se deriva del propio id del documento, igual que el
    // `webhookId` de un espacio de trabajo: es único por construcción y no hace
    // falta generar aleatoriedad dentro de una mutation, que es determinista
    // por diseño.
    const visitId = await ctx.db.insert("visits", {
      orgId: ctx.principal.orgId,
      houseId: args.houseId,
      residentId: args.residentId,
      visitorName,
      visitorPhone: args.visitorPhone?.trim() || undefined,
      code: "",
      scheduledStart: args.scheduledStart,
      scheduledEnd: args.scheduledEnd,
      status: "authorized",
      notes: args.notes?.trim() || undefined,
      createdBy: ctx.principal.actor,
    });

    const calendarLink = googleCalendarLink({
      title: `Visita: ${visitorName}`,
      description:
        args.notes?.trim() ||
        `Visita agendada para ${house.address}. Código de acceso: ${visitId}.`,
      location: house.address,
      startMs: args.scheduledStart,
      endMs: args.scheduledEnd,
    });

    await ctx.db.patch(visitId, { code: visitId, calendarLink });

    await audit(ctx, ctx.principal, {
      action: "visit.schedule",
      target: visitId,
      detail: `${visitorName} · ${house.address}`,
    });

    return { visitId, code: visitId, calendarLink };
  },
};

const cancelSpec = {
  args: { visitId: v.id("visits") },
  handler: async (ctx: WriteCtx, { visitId }: { visitId: Id<"visits"> }) => {
    const visit = await ctx.db.get(visitId);
    if (visit === null || visit.orgId !== ctx.principal.orgId) {
      throw new AccessError("Esa visita no existe en este espacio.");
    }
    if (visit.status === "checked_in" || visit.status === "checked_out") {
      throw new AccessError("Esa visita ya entró: no se puede cancelar, solo consultar.");
    }
    if (visit.status === "cancelled") return;

    await ctx.db.patch(visitId, { status: "cancelled", cancelledAt: Date.now() });
    await audit(ctx, ctx.principal, {
      action: "visit.cancel",
      target: visitId,
      detail: visit.visitorName,
    });
  },
};

const checkInSpec = {
  args: { code: v.string() },
  handler: async (ctx: WriteCtx, { code }: { code: string }) => {
    const visit = await ctx.db
      .query("visits")
      .withIndex("by_org_code", (q) =>
        q.eq("orgId", ctx.principal.orgId).eq("code", code.trim()),
      )
      .unique();

    if (visit === null) {
      throw new AccessError("Ese código no corresponde a ninguna visita agendada aquí.");
    }
    if (visit.status === "checked_in") {
      return { alreadyCheckedIn: true as const, visit: publicShape(visit) };
    }
    if (visit.status !== "authorized") {
      throw new AccessError(
        `Esta visita está "${visit.status}" y no se puede dejar entrar. Agenda una nueva si sigue vigente.`,
      );
    }

    await ctx.db.patch(visit._id, {
      status: "checked_in",
      checkedInBy: ctx.principal.actor,
      checkedInAt: Date.now(),
    });
    await audit(ctx, ctx.principal, {
      action: "visit.check_in",
      target: visit._id,
      detail: visit.visitorName,
    });

    const updated = await ctx.db.get(visit._id);
    return { alreadyCheckedIn: false as const, visit: publicShape(updated!) };
  },
};

const checkOutSpec = {
  args: { code: v.string() },
  handler: async (ctx: WriteCtx, { code }: { code: string }) => {
    const visit = await ctx.db
      .query("visits")
      .withIndex("by_org_code", (q) =>
        q.eq("orgId", ctx.principal.orgId).eq("code", code.trim()),
      )
      .unique();

    if (visit === null) {
      throw new AccessError("Ese código no corresponde a ninguna visita agendada aquí.");
    }
    if (visit.status === "checked_out") {
      return { alreadyCheckedOut: true as const };
    }
    if (visit.status !== "checked_in") {
      throw new AccessError(`Esta visita está "${visit.status}", todavía no había entrado.`);
    }

    await ctx.db.patch(visit._id, {
      status: "checked_out",
      checkedOutBy: ctx.principal.actor,
      checkedOutAt: Date.now(),
    });
    await audit(ctx, ctx.principal, {
      action: "visit.check_out",
      target: visit._id,
      detail: visit.visitorName,
    });

    return { alreadyCheckedOut: false as const };
  },
};

export const list = sessionQuery(listSpec);
export const agenda = sessionQuery(agendaSpec);
export const schedule = sessionMutation(scheduleSpec);
export const cancel = sessionMutation(cancelSpec);
export const checkIn = sessionMutation(checkInSpec);
export const checkOut = sessionMutation(checkOutSpec);

export const listForService = serviceQuery({ ...listSpec, scope: "visits:read" });
export const agendaForService = serviceQuery({ ...agendaSpec, scope: "visits:read" });
export const scheduleForService = serviceMutation({
  ...scheduleSpec,
  scope: "visits:write",
});
export const cancelForService = serviceMutation({
  ...cancelSpec,
  scope: "visits:write",
});
export const checkInForService = serviceMutation({
  ...checkInSpec,
  scope: "visits:write",
});
export const checkOutForService = serviceMutation({
  ...checkOutSpec,
  scope: "visits:write",
});
