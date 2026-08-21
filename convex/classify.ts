import { v } from "convex/values";
import { internalAction, type ActionCtx } from "./_generated/server";
import { internal } from "./_generated/api";
import type { Id } from "./_generated/dataModel";
import { sessionAction, AccessError, type ActorKind } from "./lib/principal";
import { generateContent, firstFunctionCall, GeminiError } from "./lib/llm";
import {
  CLASSIFY_TOOL,
  CLASSIFY_FUNCTION,
  Classification,
  CONFIDENCE_FLOOR,
  SYSTEM_PROMPT,
  userPrompt,
} from "./lib/classification";
import { priceUsage } from "./lib/pricing";
import { DEFAULT_CLASSIFIER_MODEL } from "./lib/models";
import { triageByRules } from "./lib/triage";

/**
 * El clasificador.
 *
 * Corre **dentro de Convex**, no en Next, y eso cambia dos cosas de fondo:
 *
 *   · El webhook contesta en milisegundos. Recibe, guarda y programa el trabajo;
 *     no se queda esperando a que un modelo conteste. Un webhook lento es un
 *     webhook al que el proveedor le mete reintentos, y cada reintento vuelve a
 *     pagar el modelo.
 *   · El reintento es de verdad. Si la API de Gemini está caída, esto se vuelve
 *     a programar con espera creciente en vez de perder el mensaje.
 *   · Y cuando ya no hay a dónde reintentar —cupo agotado, sin llave, presupuesto
 *     agotado— **no se queda sin clasificar**: entra el triage por reglas de
 *     `lib/triage.ts`, marcado como tal, con el motivo del modelo escrito en el
 *     propio mensaje. Una bandeja sin triage entierra la queja de seguridad
 *     entre publicidad, y eso no puede depender de que a nadie se le haya
 *     acabado el cupo gratuito del día.
 */
const MAX_ATTEMPTS = 3;

type Actor = { kind: ActorKind; id: string; label: string };

type Outcome =
  | {
      ok: true;
      source: "model" | "rules";
      category: string;
      confidence: number;
      lowConfidence: boolean;
      fallbackReason?: string;
    }
  | { ok: false; error: string; retryable: boolean };

async function classifyCore(
  ctx: ActionCtx,
  input: { messageId: Id<"messages">; orgId: string; actor: Actor },
): Promise<Outcome> {
  const message = await ctx.runQuery(internal.messages.byIdInternal, {
    messageId: input.messageId,
  });

  // El `orgId` se vuelve a comprobar aquí aunque el que llamó ya lo sabía: una
  // action recibe argumentos, no certezas.
  if (message === null || message.orgId !== input.orgId) {
    return { ok: false, error: "Ese mensaje ya no existe.", retryable: false };
  }

  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return {
      ok: false,
      retryable: false,
      error:
        "Falta GEMINI_API_KEY en el entorno de Convex: bunx convex env set GEMINI_API_KEY AIza...",
    };
  }

  const budget = await ctx.runQuery(internal.usage.budgetFor, {
    orgId: input.orgId,
  });
  if (budget.exhausted) {
    return {
      ok: false,
      retryable: false,
      error: `Se acabó el presupuesto del mes (${budget.limitUsd} USD). Súbelo en Ajustes o espera al corte.`,
    };
  }

  const workspace = await ctx.runQuery(internal.workspaces.byOrg, {
    orgId: input.orgId,
  });
  const model = workspace?.classifierModel ?? DEFAULT_CLASSIFIER_MODEL;

  let parsed;
  let usage;
  try {
    const result = await generateContent({
      apiKey,
      model,
      maxOutputTokens: 1024,
      system: SYSTEM_PROMPT,
      contents: [{ role: "user", parts: [{ text: userPrompt(message) }] }],
      tools: [CLASSIFY_TOOL],
      // Forzada: la respuesta llega con la forma correcta o no llega. Pedir
      // "devuelve solo JSON" funciona hasta el día que no.
      forceFunction: CLASSIFY_FUNCTION,
      retries: 1,
    });

    parsed = Classification.parse(firstFunctionCall(result)?.args);
    usage = priceUsage(model, result.usage);
  } catch (error) {
    return {
      ok: false,
      retryable: error instanceof GeminiError ? error.retryable : false,
      error: error instanceof Error ? error.message : String(error),
    };
  }

  const lowConfidence = parsed.confidence < CONFIDENCE_FLOOR;

  await ctx.runMutation(internal.messages.applyClassification, {
    messageId: input.messageId,
    category: parsed.category,
    reason: parsed.reason,
    suggestedReply: parsed.suggestedReply,
    confidence: parsed.confidence,
    lowConfidence,
    source: "model",
    by: input.actor,
  });

  await ctx.runMutation(internal.usage.recordInternal, {
    orgId: input.orgId,
    userId: input.actor.id,
    kind: "classifier",
    model,
    ...usage,
  });

  return {
    ok: true,
    source: "model",
    category: parsed.category,
    confidence: parsed.confidence,
    lowConfidence,
  };
}

/**
 * El plan B: clasificar con reglas y dejar escrito por qué no lo hizo el modelo.
 *
 * No cuesta nada y no llama a nadie, así que no se registra uso. Y no se hace
 * pasar por el modelo: queda `classifiedBy: "rules"`, que la bandeja enseña.
 */
async function applyRules(
  ctx: ActionCtx,
  input: {
    messageId: Id<"messages">;
    orgId: string;
    actor: Actor;
    motivo: string;
  },
): Promise<Outcome> {
  const message = await ctx.runQuery(internal.messages.byIdInternal, {
    messageId: input.messageId,
  });
  if (message === null || message.orgId !== input.orgId) {
    return { ok: false, error: "Ese mensaje ya no existe.", retryable: false };
  }

  const triage = triageByRules(message);
  const lowConfidence = triage.confidence < CONFIDENCE_FLOOR;

  await ctx.runMutation(internal.messages.applyClassification, {
    messageId: input.messageId,
    category: triage.category,
    reason: triage.reason,
    suggestedReply: triage.suggestedReply,
    confidence: triage.confidence,
    lowConfidence,
    source: "rules",
    fallbackReason: input.motivo,
    by: { ...input.actor, label: `${input.actor.label} (reglas)` },
  });

  return {
    ok: true,
    source: "rules",
    category: triage.category,
    confidence: triage.confidence,
    lowConfidence,
    fallbackReason: input.motivo,
  };
}

/** Lo que programa el webhook: clasificar sin nadie enfrente, con reintentos. */
export const run = internalAction({
  args: {
    messageId: v.id("messages"),
    orgId: v.string(),
    attempt: v.number(),
  },
  handler: async (ctx, { messageId, orgId, attempt }) => {
    const outcome = await classifyCore(ctx, {
      messageId,
      orgId,
      actor: { kind: "system", id: "webhook", label: "clasificador" },
    });

    if (outcome.ok) return;

    await ctx.runMutation(internal.messages.recordClassifyFailure, {
      messageId,
      error: outcome.error,
    });

    if (outcome.retryable && attempt + 1 < MAX_ATTEMPTS) {
      // Espera creciente: 5 s, luego 25 s. Si la API está caída, reintentar de
      // inmediato solo la tira más.
      await ctx.scheduler.runAfter(5_000 * 5 ** attempt, internal.classify.run, {
        messageId,
        orgId,
        attempt: attempt + 1,
      });
      return;
    }

    // Ya no hay a dónde reintentar. En vez de dejar el mensaje a ciegas, entra
    // el triage por reglas.
    await applyRules(ctx, {
      messageId,
      orgId,
      actor: { kind: "system", id: "webhook", label: "triage" },
      motivo: outcome.error,
    });
  },
});

/** El botón «Clasificar» de la bandeja: alguien lo pidió y está esperando. */
export const now = sessionAction({
  args: { messageId: v.id("messages") },
  handler: async (
    ctx,
    { messageId },
  ): Promise<{
    source: "model" | "rules";
    category: string;
    confidence: number;
    lowConfidence: boolean;
    fallbackReason?: string;
  }> => {
    const quota = await ctx.runMutation(internal.rateLimit.consumeInternal, {
      orgId: ctx.principal.orgId,
      actorId: ctx.principal.actor.id,
      bucket: "classify",
      capacity: 30,
      refillPerMinute: 10,
    });
    if (!quota.allowed) {
      throw new AccessError(
        `Vas muy rápido clasificando. Intenta en ${Math.ceil(quota.retryAfterMs / 1000)} s.`,
      );
    }

    const outcome = await classifyCore(ctx, {
      messageId,
      orgId: ctx.principal.orgId,
      actor: ctx.principal.actor,
    });

    // Alguien está esperando enfrente: no tiene caso reintentar tres veces ni
    // dejarle un error. Si el modelo no contestó, clasifican las reglas y la
    // pantalla dice que fueron ellas y por qué.
    const final = outcome.ok
      ? outcome
      : await applyRules(ctx, {
          messageId,
          orgId: ctx.principal.orgId,
          actor: ctx.principal.actor,
          motivo: outcome.error,
        });

    if (!final.ok) throw new AccessError(final.error);

    return {
      source: final.source,
      category: final.category,
      confidence: final.confidence,
      lowConfidence: final.lowConfidence,
      fallbackReason: final.fallbackReason,
    };
  },
});
