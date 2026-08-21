import { httpRouter } from "convex/server";
import { httpAction } from "./_generated/server";
import { internal } from "./_generated/api";
import { z } from "zod";
import { deriveWebhookSecret, verifySignature, constantTimeEquals } from "./lib/signature";

/**
 * Por aquí entran los mensajes de verdad: residentes escribiendo por WhatsApp,
 * correo o el formulario web del fraccionamiento.
 *
 * Vive en Convex y no en Next a propósito. Un webhook tiene un solo trabajo:
 * **recibir, guardar y contestar rápido**. Todo lo lento —clasificar con un
 * modelo, notificar, responderle a la persona— se programa y ocurre después. Si
 * el webhook se tarda, el proveedor asume que se cayó, reintenta, y cada
 * reintento vuelve a pagar el modelo.
 *
 * Aquí el camino completo es: verificar firma → una transacción → 200. El
 * clasificador arranca solo, en segundo plano, con sus propios reintentos.
 *
 * La URL de cada fraccionamiento es `/webhooks/mensajes/<webhookId>`, y su
 * secreto se deriva de la llave maestra (ver `lib/signature.ts`). Rotarlo es
 * cambiarle el `webhookId`, sin tocar nada más.
 */
const http = httpRouter();

const Payload = z.object({
  eventId: z.string().min(1).max(200),
  channel: z.enum(["whatsapp", "web", "email"]),
  sender: z.string().min(1).max(200),
  body: z.string().min(1).max(10_000),
});

const PREFIX = "/webhooks/mensajes/";

/** Hacia afuera siempre el mismo texto; el motivo exacto se queda en el log. */
function rejected(status: number, reason: string): Response {
  console.warn(`[webhook] rechazado (${status}): ${reason}`);
  return Response.json(
    { error: "No se pudo verificar la petición." },
    { status },
  );
}

http.route({
  pathPrefix: PREFIX,
  method: "POST",
  handler: httpAction(async (ctx, request) => {
    const webhookId = new URL(request.url).pathname.slice(PREFIX.length);
    if (webhookId.length === 0) return rejected(404, "sin webhookId");

    const masterKey = process.env.WEBHOOK_MASTER_KEY;
    if (!masterKey || masterKey.length < 32) {
      console.error("[webhook] falta WEBHOOK_MASTER_KEY en el entorno de Convex");
      return Response.json({ error: "Configuración incompleta." }, { status: 503 });
    }

    const workspace = await ctx.runQuery(internal.workspaces.byWebhookId, {
      webhookId,
    });
    // Un webhookId que no existe se contesta igual que una firma mala: quien
    // toque puertas no debe poder distinguir cuáles existen.
    if (workspace === null) return rejected(401, `webhookId desconocido: ${webhookId}`);

    // El cuerpo crudo, antes de parsearlo: la firma se calcula sobre los bytes
    // exactos que se enviaron, y JSON.stringify(JSON.parse(x)) no siempre es x.
    const raw = await request.text();

    const verdict = await verifySignature({
      secret: await deriveWebhookSecret(masterKey, webhookId),
      header: request.headers.get("x-signature"),
      timestampHeader: request.headers.get("x-timestamp"),
      rawBody: raw,
      now: Date.now(),
    });
    if (!verdict.ok) return rejected(verdict.status, verdict.reason);

    let parsed;
    try {
      parsed = Payload.safeParse(JSON.parse(raw));
    } catch {
      return Response.json({ error: "El cuerpo no es JSON." }, { status: 400 });
    }
    if (!parsed.success) {
      return Response.json(
        { error: "Payload inválido", detalle: parsed.error.issues },
        { status: 400 },
      );
    }

    const { eventId, ...message } = parsed.data;
    const result = await ctx.runMutation(internal.messages.receiveOnce, {
      orgId: workspace.orgId,
      eventId,
      ...message,
    });

    // Duplicado: 200 y a otra cosa. Devolver un error haría que el proveedor
    // reintente para siempre un evento que ya se procesó bien.
    if (result.duplicate) {
      return Response.json({ ok: true, duplicate: true });
    }

    if (workspace.autoClassify && result.messageId !== null) {
      // Programado, no esperado. El 200 sale ya.
      await ctx.scheduler.runAfter(0, internal.classify.run, {
        messageId: result.messageId,
        orgId: workspace.orgId,
        attempt: 0,
      });
    }

    return Response.json({ ok: true, messageId: result.messageId });
  }),
});

/**
 * La verificación de alta que piden Meta y compañía: contestan un `GET` con el
 * `hub.challenge` si el token coincide. Sin esto, dar de alta el número de
 * WhatsApp del fraccionamiento se atora en el primer paso.
 */
http.route({
  pathPrefix: PREFIX,
  method: "GET",
  handler: httpAction(async (ctx, request) => {
    const url = new URL(request.url);
    const webhookId = url.pathname.slice(PREFIX.length);
    const masterKey = process.env.WEBHOOK_MASTER_KEY;
    if (!masterKey) return new Response("no disponible", { status: 503 });

    const workspace = await ctx.runQuery(internal.workspaces.byWebhookId, {
      webhookId,
    });
    if (workspace === null) return new Response("no encontrado", { status: 404 });

    const expected = await deriveWebhookSecret(masterKey, webhookId);
    const token = url.searchParams.get("hub.verify_token") ?? "";
    if (!constantTimeEquals(token, expected)) {
      return new Response("token inválido", { status: 401 });
    }

    return new Response(url.searchParams.get("hub.challenge") ?? "ok", {
      headers: { "content-type": "text/plain" },
    });
  }),
});

export default http;
