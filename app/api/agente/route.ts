import { api } from "@/convex/_generated/api";
import {
  convexForUser,
  convexAsService,
  requireSession,
  serviceCredentials,
  agentActor,
  UnauthorizedError,
} from "@/lib/session";
import { toGeminiTools, runTool, TOOLS } from "@/lib/tools";
import { serverEnv, EnvError } from "@/lib/env";
import {
  streamGenerateContent,
  GeminiError,
  type GeminiContent,
  type GeminiPart,
} from "@/convex/lib/llm";
import { priceUsage, addUsage, EMPTY_USAGE } from "@/convex/lib/pricing";
import { DEFAULT_AGENT_MODEL } from "@/convex/lib/models";
import { log, requestId, stopwatch } from "@/lib/log";
import { explicarErrorDelModelo } from "@/lib/errores";

/**
 * El agente de la app.
 *
 * Corre en Next y no en Convex por una razón: **streaming**. Que la respuesta
 * aparezca palabra por palabra no es cosmética; es la diferencia entre un
 * asistente que se siente vivo y una pantalla en blanco de ocho segundos que
 * la administración deja de usar.
 *
 * Lo que este endpoint hace antes de gastar un solo token, en este orden:
 *   1. exige sesión;
 *   2. descuenta una ficha de la cubeta de peticiones;
 *   3. revisa el presupuesto del mes del fraccionamiento.
 *
 * Ese tercer paso es el que convierte un demo en algo que se puede vender: el
 * fraccionamiento sabe cuánto es lo máximo que puede costarle el mes, y el
 * sistema lo respeta solo.
 */
const SYSTEM = `Eres el asistente de la administración de un fraccionamiento privado
mexicano. Contestas en español claro, de usted, sin tecnicismos y sin sonar a
robot corporativo.

Cómo trabajas:
· Antes de contestarle a alguien, busca si ya es residente y en qué casa vive:
  su historial cambia la respuesta.
· Para agendar una visita necesitas el id de la casa (usa search_house) y un
  horario claro. Si la persona no dio hora, pregúntala antes de agendar.
· Cuando el asunto no se arregla con un mensaje —mantenimiento, seguridad, una
  queja que necesita revisión— abre un incidente y dile a la persona que ya
  quedó registrado.
· No inventes montos de cuota, horarios de visita ni códigos de acceso. Si no
  lo sabes, dilo y abre el incidente o pregunta el dato que falta. Prefiero que
  digas "no sé" a que quedes bien hoy y dejes mal al fraccionamiento mañana.
· Si vas a hacer varias cosas, pide las herramientas juntas en vez de una por
  una.`;

/** Cuántas vueltas de herramientas aguanta un turno antes de cortar. */
const MAX_TURNS = 8;
const MAX_OUTPUT_TOKENS = 8192;

/** Cubeta de peticiones por persona: la ráfaga que se tolera y el ritmo sostenido. */
const BURST = 10;
const PER_MINUTE = 6;

type Evento =
  | { type: "texto"; delta: string }
  | { type: "herramienta"; nombre: string; titulo: string; resumen?: string; ok?: boolean }
  | { type: "aviso"; mensaje: string }
  | { type: "error"; error: string }
  | { type: "fin"; uso: { costUsd: number }; herramientas: number };

const TERMINAL_FINISH_REASONS = new Set(["SAFETY", "RECITATION", "OTHER", "MALFORMED_FUNCTION_CALL"]);

export async function POST(request: Request) {
  const id = requestId(request);
  const elapsed = stopwatch();

  let session;
  try {
    session = await requireSession();
    serverEnv();
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return json({ error: error.message }, 401, id);
    }
    if (error instanceof EnvError) {
      return json({ error: error.message }, 503, id);
    }
    throw error;
  }

  const { message } = (await request.json()) as { message?: string };
  if (typeof message !== "string" || message.trim().length === 0) {
    return json({ error: "Falta el mensaje." }, 400, id);
  }
  if (message.length > 4000) {
    return json(
      { error: "Ese mensaje es larguísimo. Recórtalo a 4 000 caracteres." },
      400,
      id,
    );
  }

  const convex = await convexForUser();

  const quota = await convex.mutation(api.rateLimit.consume, {
    bucket: "agent",
    capacity: BURST,
    refillPerMinute: PER_MINUTE,
  });
  if (!quota.allowed) {
    const seconds = Math.ceil(quota.retryAfterMs / 1000);
    log.warn("agente: tope de peticiones", {
      requestId: id,
      orgId: session.orgId,
      route: "/api/agente",
    });
    return json(
      { error: `Vas muy rápido. Intenta en ${seconds} s.` },
      429,
      id,
      { "Retry-After": String(seconds) },
    );
  }

  // El guardián del gasto. Se revisa aquí, antes de la primera llamada, y no
  // "cuando ya nos pasó".
  const summary = await convex.query(api.usage.summary, {});
  if (summary.budget.exhausted) {
    return json(
      {
        error: `Se acabó el presupuesto de ${summary.budget.month}: ${summary.budget.limitUsd} USD. Súbelo en Ajustes o espera al corte del mes.`,
      },
      402,
      id,
    );
  }

  const workspace = await convex.query(api.workspaces.get, {});
  const model = workspace?.agentModel ?? DEFAULT_AGENT_MODEL;

  const history = await convex.query(api.chat.history, {});
  await convex.mutation(api.chat.append, { role: "user", body: message });

  // El agente opera con credenciales propias: en la bitácora se distingue
  // "lo hizo la administradora" de "lo hizo el agente por encargo de la
  // administradora".
  const toolContext = {
    convex: convexAsService(),
    credentials: serviceCredentials({
      orgId: session.orgId,
      actor: agentActor(session),
    }),
  };

  const apiKey = serverEnv().GEMINI_API_KEY;
  const tools = toGeminiTools(TOOLS);
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      // Si quien pregunta cierra la pestaña a media respuesta, `enqueue` empieza
      // a lanzar. Sin esta bandera, el catch intentaría reportar el error con
      // otro enqueue que también lanza.
      let cerrado = false;
      const send = (evento: Evento) => {
        if (cerrado) return;
        try {
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify(evento)}\n\n`),
          );
        } catch {
          cerrado = true;
        }
      };

      if (summary.budget.warning) {
        send({
          type: "aviso",
          mensaje: `Llevas ${Math.round(summary.budget.used * 100)}% del presupuesto de ${summary.budget.month}.`,
        });
      }

      const usadas: { name: string; summary: string; ok: boolean }[] = [];
      let reply = "";
      let usage = EMPTY_USAGE;
      let termino = false;

      const contents: GeminiContent[] = [
        ...history.map(
          (entry): GeminiContent => ({
            role: entry.role === "assistant" ? "model" : "user",
            parts: [{ text: entry.body }],
          }),
        ),
        { role: "user", parts: [{ text: message }] },
      ];

      try {
        for (let turn = 0; turn < MAX_TURNS; turn++) {
          let turnText = "";
          let finishReason: string | null = null;
          let turnUsage = {};
          let functionCalls: { name: string; args: unknown }[] = [];

          for await (const event of streamGenerateContent({
            apiKey,
            model,
            system: SYSTEM,
            contents,
            maxOutputTokens: MAX_OUTPUT_TOKENS,
            tools,
            signal: request.signal,
          })) {
            if (event.type === "text") {
              turnText += event.delta;
              reply += event.delta;
              send({ type: "texto", delta: event.delta });
            } else {
              finishReason = event.finishReason;
              turnUsage = event.usage;
              functionCalls = event.functionCalls;
            }
          }

          usage = addUsage(usage, priceUsage(model, turnUsage));

          if (functionCalls.length === 0) {
            if (finishReason !== null && TERMINAL_FINISH_REASONS.has(finishReason)) {
              send({
                type: "error",
                error:
                  "El modelo declinó contestar esto. Reformula o pásalo a una persona.",
              });
            } else if (finishReason === "MAX_TOKENS") {
              send({
                type: "error",
                error: "La respuesta se cortó por longitud. Pide algo más corto o divídelo en dos preguntas.",
              });
            }
            termino = true;
            break;
          }

          // El turno del modelo se vuelve a mandar tal cual —su texto, si dijo
          // algo, más cada llamada a función— porque Gemini necesita el
          // historial completo para saber a qué está respondiendo cada
          // functionResponse que sigue.
          const modelParts: GeminiPart[] = [];
          if (turnText.length > 0) modelParts.push({ text: turnText });
          for (const call of functionCalls) modelParts.push({ functionCall: call });
          contents.push({ role: "model", parts: modelParts });

          const responseParts: GeminiPart[] = [];
          for (const call of functionCalls) {
            const tool = TOOLS.find((candidate) => candidate.name === call.name);
            send({ type: "herramienta", nombre: call.name, titulo: tool?.title ?? call.name });

            try {
              const output = await runTool(call.name, call.args, toolContext);
              usadas.push({ name: call.name, summary: output.summary, ok: true });
              send({
                type: "herramienta",
                nombre: call.name,
                titulo: tool?.title ?? call.name,
                resumen: output.summary,
                ok: true,
              });
              responseParts.push({
                functionResponse: { name: call.name, response: { result: output.text } },
              });
            } catch (error) {
              const detail = (error as Error).message;
              usadas.push({ name: call.name, summary: detail, ok: false });
              send({
                type: "herramienta",
                nombre: call.name,
                titulo: tool?.title ?? call.name,
                resumen: detail,
                ok: false,
              });
              // El error se le devuelve al modelo, no se lanza: así puede
              // corregir el argumento y volver a intentar en el mismo turno.
              responseParts.push({
                functionResponse: { name: call.name, response: { error: detail } },
              });
            }
          }

          // Todos los functionResponse de un turno van juntos en UN solo
          // mensaje. Partirlos en varios le enseña al modelo a dejar de pedir
          // herramientas en paralelo, y entonces cada consulta cuesta un viaje.
          contents.push({ role: "user", parts: responseParts });
        }

        // Se acabaron las vueltas y el modelo seguía pidiendo herramientas: lo
        // que se ve es media respuesta, y hay que decirlo.
        if (!termino) {
          send({
            type: "error",
            error: `El agente se quedó a medias: llegó a ${MAX_TURNS} rondas de herramientas sin cerrar. Lo que pidió puede haber quedado sin hacer.`,
          });
        }

        if (reply.trim().length > 0) {
          await convex.mutation(api.chat.append, {
            role: "assistant",
            body: reply,
            toolCalls: usadas,
            costUsd: usage.costUsd,
          });
        }

        await convex.mutation(api.usage.record, {
          kind: "agent",
          model,
          ...usage,
        });

        send({ type: "fin", uso: { costUsd: usage.costUsd }, herramientas: usadas.length });

        log.info("agente: turno completo", {
          requestId: id,
          orgId: session.orgId,
          route: "/api/agente",
          durationMs: elapsed(),
          costUsd: usage.costUsd,
          tools: usadas.length,
        });
      } catch (error) {
        // Que alguien cierre la pestaña no es un error que valga la pena gritar.
        const aborted =
          (error as Error)?.name === "AbortError" || request.signal.aborted;
        const detail =
          error instanceof GeminiError
            ? `${error.status}: ${error.message}`
            : (error as Error).message;

        if (!aborted) {
          log.error("agente: turno fallido", {
            requestId: id,
            orgId: session.orgId,
            route: "/api/agente",
            durationMs: elapsed(),
            detail,
          });
          // El registro se queda con el error crudo; a la pantalla va la versión
          // que dice qué hacer. «429 RESOURCE_EXHAUSTED» no le sirve a nadie
          // que no haya escrito este código.
          send({ type: "error", error: explicarErrorDelModelo(detail) });
        }

        // Aunque haya fallado a media respuesta, lo que ya se gastó se cobra:
        // el costo no desaparece porque el turno haya salido mal.
        if (usage.costUsd > 0) {
          await convex
            .mutation(api.usage.record, { kind: "agent", model, ...usage })
            .catch(() => undefined);
        }
      } finally {
        try {
          controller.close();
        } catch {
          // El cliente ya se había ido y el stream estaba cerrado.
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "x-request-id": id,
    },
  });
}

function json(
  body: unknown,
  status: number,
  id: string,
  headers: Record<string, string> = {},
): Response {
  return Response.json(body, {
    status,
    headers: { "x-request-id": id, ...headers },
  });
}
