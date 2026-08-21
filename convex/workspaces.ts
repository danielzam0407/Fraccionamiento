import { v } from "convex/values";
import { internalQuery, internalMutation } from "./_generated/server";
import { internal } from "./_generated/api";
import {
  sessionQuery,
  sessionMutation,
  sessionAction,
  serviceQuery,
  AccessError,
} from "./lib/principal";
import { audit } from "./lib/audit";
import { budgetState, DEFAULT_MONTHLY_BUDGET_USD } from "./lib/budget";
import { deriveWebhookSecret } from "./lib/signature";
import { isPersonalWorkspace } from "./lib/ids";
import {
  DEFAULT_AGENT_MODEL,
  DEFAULT_CLASSIFIER_MODEL,
  isKnownModel,
} from "./lib/models";

/**
 * El espacio de trabajo: un fraccionamiento, y lo que decide por su cuenta.
 *
 * Se crea solo la primera vez que alguien entra. Nadie tiene que "dar de alta"
 * nada, y a la vez cada fila de la base ya tiene a quién pertenecer desde el
 * primer segundo.
 */

export const get = sessionQuery({
  args: {},
  handler: async (ctx) => {
    const workspace = await ctx.db
      .query("workspaces")
      .withIndex("by_org", (q) => q.eq("orgId", ctx.principal.orgId))
      .unique();

    if (workspace === null) return null;

    return {
      orgId: workspace.orgId,
      displayName: workspace.displayName,
      personal: isPersonalWorkspace(workspace.orgId),
      monthlyBudgetUsd: workspace.monthlyBudgetUsd,
      autoClassify: workspace.autoClassify,
      webhookId: workspace.webhookId,
      agentModel: workspace.agentModel ?? DEFAULT_AGENT_MODEL,
      classifierModel: workspace.classifierModel ?? DEFAULT_CLASSIFIER_MODEL,
      budget: await budgetState(
        ctx,
        workspace.orgId,
        workspace.monthlyBudgetUsd,
        Date.now(),
      ),
    };
  },
});

/**
 * Crea el espacio si no existe. Idempotente: dos pestañas abiertas a la vez no
 * dejan dos espacios, porque la comprobación y la inserción van en la misma
 * transacción.
 */
export const ensure = sessionMutation({
  args: { displayName: v.optional(v.string()) },
  handler: async (ctx, { displayName }) => {
    const existing = await ctx.db
      .query("workspaces")
      .withIndex("by_org", (q) => q.eq("orgId", ctx.principal.orgId))
      .unique();

    if (existing !== null) return existing._id;

    const workspaceId = await ctx.db.insert("workspaces", {
      orgId: ctx.principal.orgId,
      displayName:
        displayName?.trim() ||
        (isPersonalWorkspace(ctx.principal.orgId)
          ? `Espacio de ${ctx.principal.actor.label}`
          : "Nuevo fraccionamiento"),
      monthlyBudgetUsd: DEFAULT_MONTHLY_BUDGET_USD,
      autoClassify: true,
      // La ruta pública del webhook. Usar el propio id del documento evita
      // inventar aleatoriedad dentro de una mutation, que es determinista por
      // diseño. Se rota con `rotateWebhook`, que sí corre en una action.
      webhookId: "",
      createdBy: ctx.principal.actor.id,
    });
    await ctx.db.patch(workspaceId, { webhookId: workspaceId });

    await audit(ctx, ctx.principal, {
      action: "workspace.create",
      target: ctx.principal.orgId,
    });

    return workspaceId;
  },
});

export const update = sessionMutation({
  args: {
    displayName: v.optional(v.string()),
    monthlyBudgetUsd: v.optional(v.number()),
    autoClassify: v.optional(v.boolean()),
    agentModel: v.optional(v.string()),
    classifierModel: v.optional(v.string()),
  },
  handler: async (ctx, args) => {
    const workspace = await ctx.db
      .query("workspaces")
      .withIndex("by_org", (q) => q.eq("orgId", ctx.principal.orgId))
      .unique();
    if (workspace === null) throw new AccessError("Ese fraccionamiento no existe.");

    if (args.monthlyBudgetUsd !== undefined) {
      if (!Number.isFinite(args.monthlyBudgetUsd) || args.monthlyBudgetUsd < 0) {
        throw new AccessError("El presupuesto tiene que ser un número positivo.");
      }
      if (args.monthlyBudgetUsd > 10_000) {
        throw new AccessError(
          "Ese presupuesto se ve como un dedo de más. El tope es 10 000 USD al mes.",
        );
      }
    }
    for (const model of [args.agentModel, args.classifierModel]) {
      if (model !== undefined && !isKnownModel(model)) {
        throw new AccessError(`No conozco el modelo "${model}".`);
      }
    }

    const patch = {
      ...(args.displayName !== undefined
        ? { displayName: args.displayName.trim() }
        : {}),
      ...(args.monthlyBudgetUsd !== undefined
        ? { monthlyBudgetUsd: args.monthlyBudgetUsd }
        : {}),
      ...(args.autoClassify !== undefined
        ? { autoClassify: args.autoClassify }
        : {}),
      ...(args.agentModel !== undefined ? { agentModel: args.agentModel } : {}),
      ...(args.classifierModel !== undefined
        ? { classifierModel: args.classifierModel }
        : {}),
    };

    await ctx.db.patch(workspace._id, patch);
    await audit(ctx, ctx.principal, {
      action: "workspace.update",
      target: ctx.principal.orgId,
      detail: Object.keys(patch).join(", "),
    });
  },
});

/** Lo que necesita el servidor de Next para operar en nombre de alguien. */
export const forService = serviceQuery({
  args: {},
  handler: async (ctx) => {
    const workspace = await ctx.db
      .query("workspaces")
      .withIndex("by_org", (q) => q.eq("orgId", ctx.principal.orgId))
      .unique();
    if (workspace === null) return null;

    return {
      displayName: workspace.displayName,
      autoClassify: workspace.autoClassify,
      agentModel: workspace.agentModel ?? DEFAULT_AGENT_MODEL,
      classifierModel: workspace.classifierModel ?? DEFAULT_CLASSIFIER_MODEL,
      budget: await budgetState(
        ctx,
        workspace.orgId,
        workspace.monthlyBudgetUsd,
        Date.now(),
      ),
    };
  },
});

/**
 * El secreto con el que el proveedor firma los webhooks de este fraccionamiento.
 *
 * No está guardado en ningún lado: se deriva de la llave maestra y del
 * `webhookId`. Se enseña en pantalla cuando alguien lo pide, y quien lo pide
 * tiene que tener sesión en ese espacio.
 */
export const signingSecret = sessionAction({
  args: {},
  handler: async (ctx): Promise<{ url: string; secret: string }> => {
    const workspace = await ctx.runQuery(internal.workspaces.byOrg, {
      orgId: ctx.principal.orgId,
    });
    if (workspace === null) throw new AccessError("Ese fraccionamiento no existe.");

    const masterKey = process.env.WEBHOOK_MASTER_KEY;
    if (!masterKey || masterKey.length < 32) {
      throw new AccessError(
        "Falta WEBHOOK_MASTER_KEY en el entorno de Convex (mínimo 32 caracteres).",
      );
    }

    const siteUrl = process.env.CONVEX_SITE_URL ?? "";
    return {
      url: `${siteUrl}/webhooks/mensajes/${workspace.webhookId}`,
      secret: await deriveWebhookSecret(masterKey, workspace.webhookId),
    };
  },
});

/** Rota la ruta del webhook: la anterior deja de funcionar de inmediato. */
export const rotateWebhook = sessionAction({
  args: {},
  handler: async (ctx): Promise<string> => {
    const webhookId = crypto.randomUUID().replace(/-/g, "");
    await ctx.runMutation(internal.workspaces.setWebhookId, {
      orgId: ctx.principal.orgId,
      webhookId,
      actorId: ctx.principal.actor.id,
      actorLabel: ctx.principal.actor.label,
    });
    return webhookId;
  },
});

// --- Internas: solo desde otra función de Convex --------------------------

export const byOrg = internalQuery({
  args: { orgId: v.string() },
  handler: async (ctx, { orgId }) =>
    ctx.db
      .query("workspaces")
      .withIndex("by_org", (q) => q.eq("orgId", orgId))
      .unique(),
});

export const byWebhookId = internalQuery({
  args: { webhookId: v.string() },
  handler: async (ctx, { webhookId }) =>
    ctx.db
      .query("workspaces")
      .withIndex("by_webhook", (q) => q.eq("webhookId", webhookId))
      .unique(),
});

export const setWebhookId = internalMutation({
  args: {
    orgId: v.string(),
    webhookId: v.string(),
    actorId: v.string(),
    actorLabel: v.string(),
  },
  handler: async (ctx, { orgId, webhookId, actorId, actorLabel }) => {
    const workspace = await ctx.db
      .query("workspaces")
      .withIndex("by_org", (q) => q.eq("orgId", orgId))
      .unique();
    if (workspace === null) throw new AccessError("Ese fraccionamiento no existe.");

    const taken = await ctx.db
      .query("workspaces")
      .withIndex("by_webhook", (q) => q.eq("webhookId", webhookId))
      .unique();
    if (taken !== null && taken._id !== workspace._id) {
      throw new AccessError("Esa ruta de webhook ya está tomada. Intenta otra vez.");
    }

    await ctx.db.patch(workspace._id, { webhookId });
    await audit(
      ctx,
      {
        orgId,
        actor: { kind: "user", id: actorId, label: actorLabel },
        scopes: "all",
      },
      { action: "workspace.rotate_webhook", target: orgId },
    );
  },
});
