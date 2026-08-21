import { v } from "convex/values";
import { mutation, internalMutation } from "./_generated/server";
import { internal } from "./_generated/api";
import {
  sessionQuery,
  sessionMutation,
  sessionAction,
  assertServiceToken,
  AccessError,
  SCOPES,
} from "./lib/principal";
import { audit } from "./lib/audit";
import { sha256Hex, toHex } from "./lib/signature";

/**
 * Llaves de máquina.
 *
 * Es lo que un fraccionamiento pega en su propio agente —una caseta
 * automatizada, un chatbot en su sitio— para operar por MCP. Tres cosas que
 * casi ningún ejemplo hace y que aquí no son opcionales:
 *
 *   1. **Solo se guarda el hash.** Del secreto no queda copia. Si alguien se
 *      lleva la base, no se lleva las llaves; y si la llave se pierde, no se
 *      "recupera", se genera otra.
 *   2. **Cada llave trae permisos.** Una llave de solo lectura para el tablero
 *      de la administración no puede autorizar visitas ni abrir incidentes.
 *   3. **Se revocan y dejan rastro.** Con fecha de último uso, para poder
 *      apagar la que lleva tres meses sin usarse.
 */
const KEY_PREFIX = "prt_";
const PREFIX_VISIBLE = 8;

export const list = sessionQuery({
  args: {},
  handler: async (ctx) => {
    const keys = await ctx.db
      .query("apiKeys")
      .withIndex("by_org", (q) => q.eq("orgId", ctx.principal.orgId))
      .order("desc")
      .take(50);

    return keys.map((key) => ({
      _id: key._id,
      name: key.name,
      prefix: key.prefix,
      scopes: key.scopes,
      createdAt: key._creationTime,
      lastUsedAt: key.lastUsedAt ?? null,
      revokedAt: key.revokedAt ?? null,
    }));
  },
});

/**
 * Genera una llave. El secreto se devuelve **una sola vez**: después ya no
 * existe en ningún lado más que en las manos de quien lo copió.
 */
export const issue = sessionAction({
  args: { name: v.string(), scopes: v.array(v.string()) },
  handler: async (ctx, { name, scopes }): Promise<{ key: string; prefix: string }> => {
    const clean = name.trim();
    if (clean.length === 0) {
      throw new AccessError("Ponle nombre a la llave: sirve para saber cuál apagar.");
    }
    const unknown = scopes.filter(
      (scope) => !(SCOPES as readonly string[]).includes(scope),
    );
    if (unknown.length > 0) {
      throw new AccessError(`Permisos que no existen: ${unknown.join(", ")}`);
    }
    if (scopes.length === 0) {
      throw new AccessError("Una llave sin permisos no sirve para nada.");
    }

    const secret =
      KEY_PREFIX + toHex(crypto.getRandomValues(new Uint8Array(24)));

    await ctx.runMutation(internal.apiKeys.store, {
      orgId: ctx.principal.orgId,
      name: clean,
      prefix: secret.slice(0, PREFIX_VISIBLE),
      hash: await sha256Hex(secret),
      scopes,
      actorId: ctx.principal.actor.id,
      actorLabel: ctx.principal.actor.label,
    });

    return { key: secret, prefix: secret.slice(0, PREFIX_VISIBLE) };
  },
});

export const revoke = sessionMutation({
  args: { keyId: v.id("apiKeys") },
  handler: async (ctx, { keyId }) => {
    const key = await ctx.db.get(keyId);
    // Ojo con el `!==`: sin esta comparación, cualquiera con sesión podría
    // revocar la llave de otro fraccionamiento nada más pasando su id.
    if (key === null || key.orgId !== ctx.principal.orgId) {
      throw new AccessError("Esa llave no existe en este espacio.");
    }
    if (key.revokedAt !== undefined) return;

    await ctx.db.patch(keyId, { revokedAt: Date.now() });
    await audit(ctx, ctx.principal, {
      action: "api_key.revoke",
      target: key.prefix,
      detail: key.name,
    });
  },
});

// --- Lo que llama el servidor de Next -------------------------------------

/**
 * Resuelve una llave a un fraccionamiento y sus permisos.
 *
 * Es el único punto donde se acepta un token de servicio sin decir sobre qué
 * espacio se opera: averiguarlo es justamente lo que hace.
 *
 * Recibe el hash, no el secreto: Next lo calcula y el secreto en claro no viaja
 * dos veces por la red ni aparece en los logs de Convex.
 */
export const authenticate = mutation({
  args: { token: v.string(), hash: v.string() },
  handler: async (ctx, { token, hash }) => {
    assertServiceToken(token);

    const key = await ctx.db
      .query("apiKeys")
      .withIndex("by_hash", (q) => q.eq("hash", hash))
      .unique();

    if (key === null) return null;
    if (key.revokedAt !== undefined) {
      return { error: "Esa llave está revocada." as const };
    }
    if (key.expiresAt !== undefined && key.expiresAt < Date.now()) {
      return { error: "Esa llave ya venció." as const };
    }

    // Se anota el uso, pero no en cada llamada: una escritura por petición MCP
    // multiplica el costo de la tabla sin decir nada nuevo. Con un minuto de
    // resolución alcanza para saber si una llave sigue viva.
    const now = Date.now();
    if (key.lastUsedAt === undefined || now - key.lastUsedAt > 60_000) {
      await ctx.db.patch(key._id, { lastUsedAt: now });
    }

    return {
      orgId: key.orgId,
      keyId: key._id,
      name: key.name,
      prefix: key.prefix,
      scopes: key.scopes,
    };
  },
});

export const store = internalMutation({
  args: {
    orgId: v.string(),
    name: v.string(),
    prefix: v.string(),
    hash: v.string(),
    scopes: v.array(v.string()),
    actorId: v.string(),
    actorLabel: v.string(),
  },
  handler: async (ctx, args) => {
    const keyId = await ctx.db.insert("apiKeys", {
      orgId: args.orgId,
      name: args.name,
      prefix: args.prefix,
      hash: args.hash,
      scopes: args.scopes,
      createdBy: args.actorId,
    });

    await audit(
      ctx,
      {
        orgId: args.orgId,
        actor: { kind: "user", id: args.actorId, label: args.actorLabel },
        scopes: "all",
      },
      {
        action: "api_key.issue",
        target: args.prefix,
        detail: `${args.name} · ${args.scopes.join(" ")}`,
      },
    );

    return keyId;
  },
});
