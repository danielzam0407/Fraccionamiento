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

/**
 * Casas del fraccionamiento.
 *
 * Mismo patrón que el resto del backend: el handler se escribe una vez y se
 * publica dos veces, una detrás de la guarda de sesión (el navegador) y otra
 * detrás de la guarda de servicio (el agente por MCP).
 */
type ReadCtx = QueryCtx & { principal: Principal };
type WriteCtx = MutationCtx & { principal: Principal };

function publicShape(house: Doc<"houses">) {
  return {
    _id: house._id,
    address: house.address,
    section: house.section ?? null,
    notes: house.notes ?? null,
  };
}

const listSpec = {
  args: {},
  handler: async (ctx: ReadCtx) => {
    const houses = await ctx.db
      .query("houses")
      .withIndex("by_org", (q) => q.eq("orgId", ctx.principal.orgId))
      .order("desc")
      .take(500);
    return houses.map(publicShape);
  },
};

/** Búsqueda simple por coincidencia parcial del domicilio o la sección. */
const searchSpec = {
  args: { term: v.string() },
  handler: async (ctx: ReadCtx, { term }: { term: string }) => {
    const needle = term.trim().toLowerCase();
    if (needle.length === 0) return [];

    const houses = await ctx.db
      .query("houses")
      .withIndex("by_org", (q) => q.eq("orgId", ctx.principal.orgId))
      .take(500);

    return houses
      .filter(
        (house) =>
          house.address.toLowerCase().includes(needle) ||
          house.section?.toLowerCase().includes(needle),
      )
      .slice(0, 10)
      .map(publicShape);
  },
};

const createSpec = {
  args: {
    address: v.string(),
    section: v.optional(v.string()),
    notes: v.optional(v.string()),
  },
  handler: async (
    ctx: WriteCtx,
    args: { address: string; section?: string; notes?: string },
  ) => {
    const address = args.address.trim();
    if (address.length === 0) {
      throw new AccessError("La casa necesita domicilio.");
    }

    const houseId = await ctx.db.insert("houses", {
      orgId: ctx.principal.orgId,
      address,
      section: args.section?.trim() || undefined,
      notes: args.notes?.trim() || undefined,
      createdBy: ctx.principal.actor.id,
    });

    await audit(ctx, ctx.principal, {
      action: "house.create",
      target: houseId,
      detail: address,
    });

    return { houseId };
  },
};

export const list = sessionQuery(listSpec);
export const search = sessionQuery(searchSpec);
export const create = sessionMutation(createSpec);

export const listForService = serviceQuery({ ...listSpec, scope: "houses:read" });
export const searchForService = serviceQuery({
  ...searchSpec,
  scope: "houses:read",
});
export const createForService = serviceMutation({
  ...createSpec,
  scope: "houses:write",
});

/** Confirma que una casa exista en este espacio. La usan visits.ts y residents.ts. */
export async function requireHouse(
  ctx: ReadCtx,
  houseId: Id<"houses">,
): Promise<Doc<"houses">> {
  const house = await ctx.db.get(houseId);
  if (house === null || house.orgId !== ctx.principal.orgId) {
    throw new AccessError("Esa casa no existe en este espacio.");
  }
  return house;
}
