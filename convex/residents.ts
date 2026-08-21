import { v } from "convex/values";
import type { Doc, Id } from "./_generated/dataModel";
import type { QueryCtx, MutationCtx } from "./_generated/server";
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

/**
 * Residentes.
 *
 * Es la tabla que en taller-hailo se llama `customers`. Mismo patrón: el
 * handler se escribe una vez y se publica dos veces, una detrás de la guarda
 * de sesión (el navegador) y otra detrás de la guarda de servicio (el agente
 * por MCP). Escribir dos handlers "porque el agente necesita algo distinto" es
 * cómo empiezan los huecos.
 */
type ReadCtx = QueryCtx & { principal: Principal };
type WriteCtx = MutationCtx & { principal: Principal };

/** Solo los dígitos. "+52 477 123 4567" y "4771234567" tienen que encontrarse. */
export function digitsOf(phone: string): string {
  return phone.replace(/\D+/g, "");
}

function publicShape(resident: Doc<"residents">) {
  return {
    _id: resident._id,
    name: resident.name,
    phone: resident.phone,
    email: resident.email ?? null,
    houseId: resident.houseId ?? null,
    notes: resident.notes ?? null,
  };
}

const listSpec = {
  args: {},
  handler: async (ctx: ReadCtx) => {
    const residents = await ctx.db
      .query("residents")
      .withIndex("by_org", (q) => q.eq("orgId", ctx.principal.orgId))
      .order("desc")
      .take(200);
    return residents.map(publicShape);
  },
};

const searchSpec = {
  args: { term: v.string() },
  handler: async (ctx: ReadCtx, { term }: { term: string }) => {
    const needle = term.trim();
    if (needle.length === 0) return [];

    const orgId = ctx.principal.orgId;
    const found = new Map<string, Doc<"residents">>();

    // Por nombre: índice de texto de Convex. Antes esto era traerse la tabla
    // completa y filtrarla en memoria — con 200 residentes no se nota y con
    // 5 000 se cae, que es justo cuando el fraccionamiento ya está pagando.
    const byName = await ctx.db
      .query("residents")
      .withSearchIndex("search_name", (q) =>
        q.search("name", needle).eq("orgId", orgId),
      )
      .take(10);
    for (const resident of byName) found.set(resident._id, resident);

    // Por teléfono: prefijo sobre los dígitos.
    const digits = digitsOf(needle);
    if (digits.length >= 3) {
      const byPhone = await ctx.db
        .query("residents")
        .withIndex("by_org_phone", (q) =>
          q
            .eq("orgId", orgId)
            .gte("phoneDigits", digits)
            .lt("phoneDigits", `${digits}￿`),
        )
        .take(10);
      for (const resident of byPhone) found.set(resident._id, resident);
    }

    return [...found.values()].map(publicShape);
  },
};

const createSpec = {
  args: {
    name: v.string(),
    phone: v.string(),
    email: v.optional(v.string()),
    houseId: v.optional(v.id("houses")),
    notes: v.optional(v.string()),
  },
  handler: async (
    ctx: WriteCtx,
    args: {
      name: string;
      phone: string;
      email?: string;
      houseId?: Id<"houses">;
      notes?: string;
    },
  ) => {
    const name = args.name.trim();
    const phone = args.phone.trim();
    if (name.length === 0) throw new AccessError("El residente necesita nombre.");
    if (digitsOf(phone).length < 8) {
      throw new AccessError(`"${phone}" no parece un teléfono.`);
    }
    if (args.houseId !== undefined) await requireHouse(ctx, args.houseId);

    const phoneDigits = digitsOf(phone);
    const existing = await ctx.db
      .query("residents")
      .withIndex("by_org_phone", (q) =>
        q.eq("orgId", ctx.principal.orgId).eq("phoneDigits", phoneDigits),
      )
      .first();
    if (existing !== null) {
      // No es un error: el agente da de alta sin preguntar y así no se llena la
      // base de duplicados con el mismo teléfono.
      return { residentId: existing._id, created: false };
    }

    const residentId = await ctx.db.insert("residents", {
      orgId: ctx.principal.orgId,
      name,
      phone,
      phoneDigits,
      email: args.email?.trim() || undefined,
      houseId: args.houseId,
      notes: args.notes?.trim() || undefined,
      createdBy: ctx.principal.actor.id,
    });

    await audit(ctx, ctx.principal, {
      action: "resident.create",
      target: residentId,
      detail: name,
    });

    return { residentId, created: true };
  },
};

const addNoteSpec = {
  args: { residentId: v.id("residents"), note: v.string() },
  handler: async (
    ctx: WriteCtx,
    { residentId, note }: { residentId: Id<"residents">; note: string },
  ) => {
    const resident = await ctx.db.get(residentId);
    if (resident === null || resident.orgId !== ctx.principal.orgId) {
      throw new AccessError("Ese residente no existe en este espacio.");
    }

    const clean = note.trim();
    if (clean.length === 0) throw new AccessError("La nota viene vacía.");

    const stamped = `${clean} — ${ctx.principal.actor.label}`;
    await ctx.db.patch(residentId, {
      notes: resident.notes ? `${resident.notes}\n${stamped}` : stamped,
    });

    await audit(ctx, ctx.principal, {
      action: "resident.note",
      target: residentId,
      detail: clean,
    });
  },
};

export const list = sessionQuery(listSpec);
export const search = sessionQuery(searchSpec);
export const create = sessionMutation(createSpec);
export const addNote = sessionMutation(addNoteSpec);

export const searchForService = serviceQuery({
  ...searchSpec,
  scope: "residents:read",
});
export const createForService = serviceMutation({
  ...createSpec,
  scope: "residents:write",
});
export const addNoteForService = serviceMutation({
  ...addNoteSpec,
  scope: "residents:write",
});

/** Confirma que un residente exista en este espacio. La usa visits.ts. */
export async function requireResident(
  ctx: ReadCtx,
  residentId: Id<"residents">,
): Promise<Doc<"residents">> {
  const resident = await ctx.db.get(residentId);
  if (resident === null || resident.orgId !== ctx.principal.orgId) {
    throw new AccessError("Ese residente no existe en este espacio.");
  }
  return resident;
}
