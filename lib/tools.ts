import { z } from "zod";
import type { ConvexHttpClient } from "convex/browser";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import type { Scope, ServiceCredentials } from "@/convex/lib/principal";
import type { GeminiToolSchema } from "@/convex/lib/llm";

/**
 * Las herramientas del fraccionamiento, escritas una sola vez.
 *
 * De este archivo salen dos consumidores y ninguno tiene lógica propia:
 *
 *   · `app/api/mcp/route.ts`    — las publica por MCP        → agentes de fuera
 *                                 (Claude Code, o el sistema del fraccionamiento).
 *   · `app/api/agente/route.ts` — las ejecuta con streaming  → el agente de la app.
 *
 * **Es el corazón del producto.** Cualquier starter te da login y base de datos;
 * lo que se vende aquí es que `schedule_visit` se escribe una vez y de inmediato
 * la puede llamar el chat de la app, la terminal de quien desarrolla y, mañana,
 * la caseta automatizada del fraccionamiento. Si te ves editando un route
 * handler para "registrar" una herramienta, te saliste del camino.
 *
 * Tres cosas que cada herramienta trae y que la mayoría de los ejemplos no:
 *
 *   1. **Un permiso.** La llave de API que la llama tiene que traerlo. Una llave
 *      de solo lectura no puede autorizar una visita.
 *   2. **Una anotación de si lee o escribe.** El cliente MCP se lo enseña a la
 *      persona antes de aprobar la llamada.
 *   3. **Salida estructurada además de texto.** El modelo lee la prosa; el
 *      sistema que integra lee el JSON. Los dos salen de la misma corrida.
 */
export type ToolContext = {
  convex: ConvexHttpClient;
  credentials: ServiceCredentials;
};

export type ToolResult = {
  /** Lo que lee el modelo. Prosa útil, no un volcado de la base. */
  text: string;
  /** Lo que lee un sistema. Va como `structuredContent` en MCP. */
  data?: unknown;
  /** Una línea para la bitácora y para la interfaz. */
  summary: string;
};

export type Tool = {
  name: string;
  title: string;
  description: string;
  scope: Scope;
  readOnly: boolean;
  input: z.ZodObject<z.ZodRawShape>;
  run: (args: unknown, context: ToolContext) => Promise<ToolResult>;
};

function defineTool<S extends z.ZodObject<z.ZodRawShape>>(spec: {
  name: string;
  title: string;
  description: string;
  scope: Scope;
  readOnly: boolean;
  input: S;
  run: (args: z.infer<S>, context: ToolContext) => Promise<ToolResult>;
}): Tool {
  return {
    ...spec,
    // Zod valida antes de que nada toque la base. Si el modelo alucinó un
    // argumento, se cae aquí con un mensaje claro y no a media mutation.
    run: (args, context) => spec.run(spec.input.parse(args), context),
  };
}

/** Azúcar: cada llamada a Convex lleva las credenciales de servicio. */
function withService<T extends object>(
  args: T,
  context: ToolContext,
): T & { service: ServiceCredentials } {
  return { ...args, service: context.credentials };
}

const PRIORITY_HINT =
  "high solo si hay un riesgo de seguridad o algo urgente parado; " +
  "low si puede esperar a la semana que entra";

export const TOOLS: Tool[] = [
  defineTool({
    name: "search_house",
    title: "Buscar casa",
    description:
      "Busca una casa por domicilio o sección y devuelve su id. Úsala ANTES de " +
      "registrar un residente o agendar una visita: las dos herramientas " +
      "necesitan el id de la casa, no su domicilio en texto.",
    scope: "houses:read",
    readOnly: true,
    input: z.object({
      term: z
        .string()
        .min(1)
        .describe("Domicilio o sección, completo o parcial. Ej: 'Roble 12' o 'Norte'"),
    }),
    run: async ({ term }, context) => {
      const houses = await context.convex.query(
        api.houses.searchForService,
        withService({ term }, context),
      );

      if (houses.length === 0) {
        return {
          text: `No hay ninguna casa que coincida con "${term}". Confírmale el domicilio exacto a quien pregunta.`,
          data: { houses: [] },
          summary: `sin coincidencias para "${term}"`,
        };
      }

      return {
        text: JSON.stringify(houses, null, 2),
        data: { houses },
        summary: `${houses.length} casa(s) para "${term}"`,
      };
    },
  }),

  defineTool({
    name: "search_resident",
    title: "Buscar residente",
    description:
      "Busca un residente por nombre o teléfono y devuelve sus datos, su casa y " +
      "sus notas. Úsala ANTES de contestarle a alguien: saber en qué casa vive " +
      "y qué historial trae cambia por completo la respuesta.",
    scope: "residents:read",
    readOnly: true,
    input: z.object({
      term: z
        .string()
        .min(1)
        .describe("Nombre o teléfono, completo o parcial. Ej: 'Marisol' o '477'"),
    }),
    run: async ({ term }, context) => {
      const residents = await context.convex.query(
        api.residents.searchForService,
        withService({ term }, context),
      );

      if (residents.length === 0) {
        return {
          text: `No hay ningún residente que coincida con "${term}". Trátalo como contacto nuevo: si te da su nombre, teléfono y casa, dalo de alta con register_resident.`,
          data: { residents: [] },
          summary: `sin coincidencias para "${term}"`,
        };
      }

      return {
        text: JSON.stringify(residents, null, 2),
        data: { residents },
        summary: `${residents.length} residente(s) para "${term}"`,
      };
    },
  }),

  defineTool({
    name: "register_resident",
    title: "Dar de alta un residente",
    description:
      "Registra un residente nuevo, ligado a una casa. Úsala cuando alguien que " +
      "no está en la base te da su nombre, teléfono y domicilio. Busca primero " +
      "la casa con search_house: esta herramienta necesita su id. Si el " +
      "teléfono ya existe no duplica: te devuelve el residente que ya estaba.",
    scope: "residents:write",
    readOnly: false,
    input: z.object({
      name: z.string().min(1).describe("Cómo se llama, tal como lo dijo"),
      phone: z
        .string()
        .min(8)
        .describe("Su teléfono, con lada. Ej: '+52 477 123 4567'"),
      houseId: z
        .string()
        .min(1)
        .describe("El _id de la casa, tal como viene de search_house"),
      email: z.string().optional().describe("Si lo dio; si no, omítelo"),
      notes: z
        .string()
        .optional()
        .describe("Qué pidió o qué hay que recordar de este residente"),
    }),
    run: async (args, context) => {
      const result = await context.convex.mutation(
        api.residents.createForService,
        withService(
          { ...args, houseId: args.houseId as Id<"houses"> },
          context,
        ),
      );

      return result.created
        ? {
            text: `Residente dado de alta: ${args.name} (${args.phone}).`,
            data: result,
            summary: `alta de ${args.name}`,
          }
        : {
            text: `Ese teléfono ya estaba registrado; no se duplicó. Usa search_resident para ver sus datos.`,
            data: result,
            summary: `${args.phone} ya existía`,
          };
    },
  }),

  defineTool({
    name: "add_resident_note",
    title: "Anotar en el expediente",
    description:
      "Agrega una nota al expediente de un residente. Úsala para dejar por " +
      "escrito lo que se acordó o lo que hay que recordar la próxima vez. " +
      "La nota queda firmada con quién la puso.",
    scope: "residents:write",
    readOnly: false,
    input: z.object({
      residentId: z
        .string()
        .min(1)
        .describe("El _id del residente, tal como viene de search_resident"),
      note: z
        .string()
        .min(1)
        .describe("Una o dos frases. Lo que le serviría a quien lo atienda después"),
    }),
    run: async ({ residentId, note }, context) => {
      await context.convex.mutation(
        api.residents.addNoteForService,
        withService(
          { residentId: residentId as Id<"residents">, note },
          context,
        ),
      );
      return {
        text: "Nota agregada al expediente.",
        data: { ok: true },
        summary: note.slice(0, 60),
      };
    },
  }),

  defineTool({
    name: "list_new_messages",
    title: "Mensajes sin atender",
    description:
      "Devuelve los mensajes de la bandeja que nadie ha contestado todavía, con " +
      "su clasificación si ya la tienen. Úsala cuando te pregunten qué hay " +
      "pendiente o por dónde empezar.",
    scope: "messages:read",
    readOnly: true,
    input: z.object({}),
    run: async (_args, context) => {
      const messages = await context.convex.query(
        api.messages.listNewForService,
        withService({}, context),
      );

      if (messages.length === 0) {
        return {
          text: "La bandeja está limpia: no hay mensajes sin atender.",
          data: { messages: [] },
          summary: "bandeja limpia",
        };
      }

      return {
        text: JSON.stringify(messages, null, 2),
        data: { messages },
        summary: `${messages.length} sin atender`,
      };
    },
  }),

  defineTool({
    name: "get_message",
    title: "Leer un mensaje",
    description:
      "Trae un mensaje completo por su id, con su clasificación y la respuesta " +
      "sugerida. Úsala cuando necesites el texto exacto antes de contestar.",
    scope: "messages:read",
    readOnly: true,
    input: z.object({
      messageId: z.string().min(1).describe("El _id del mensaje"),
    }),
    run: async ({ messageId }, context) => {
      const message = await context.convex.query(
        api.messages.getForService,
        withService({ messageId: messageId as Id<"messages"> }, context),
      );

      if (message === null) {
        return {
          text: "Ese mensaje no existe en este fraccionamiento.",
          data: { message: null },
          summary: "no encontrado",
        };
      }

      return {
        text: JSON.stringify(message, null, 2),
        data: { message },
        summary: `${message.channel} de ${message.sender}`,
      };
    },
  }),

  defineTool({
    name: "answer_message",
    title: "Contestar un mensaje",
    description:
      "Guarda la respuesta para un mensaje de la bandeja y lo marca como " +
      "contestado. Úsala SOLO cuando de verdad resolviste el asunto. Si hace " +
      "falta que una persona revise algo, o si tendrías que inventar un monto " +
      "de cuota, un horario o un código de acceso, abre un incidente o agenda " +
      "la visita en su lugar.",
    scope: "messages:write",
    readOnly: false,
    input: z.object({
      messageId: z
        .string()
        .min(1)
        .describe("El _id del mensaje, tal como viene de list_new_messages"),
      reply: z
        .string()
        .min(1)
        .describe("La respuesta para la persona, en español y de usted"),
    }),
    run: async ({ messageId, reply }, context) => {
      const result = await context.convex.mutation(
        api.messages.answerForService,
        withService({ messageId: messageId as Id<"messages">, reply }, context),
      );

      return result.alreadyAnswered
        ? {
            text: "Ese mensaje ya estaba contestado; no se sobrescribió.",
            data: result,
            summary: "ya estaba contestado",
          }
        : {
            text: "Mensaje contestado y marcado como cerrado.",
            data: result,
            summary: reply.slice(0, 60),
          };
    },
  }),

  defineTool({
    name: "inbox_summary",
    title: "Cómo va la bandeja",
    description:
      "Cuántos mensajes hay sin atender, clasificados y contestados. Úsala para " +
      "arrancar una conversación de «¿cómo vamos?» sin traerte la bandeja entera.",
    scope: "messages:read",
    readOnly: true,
    input: z.object({}),
    run: async (_args, context) => {
      const stats = await context.convex.query(
        api.messages.statsForService,
        withService({}, context),
      );

      return {
        text: `Sin atender: ${stats.new}. Clasificados sin contestar: ${stats.classified}. Contestados: ${stats.answered}.`,
        data: stats,
        summary: `${stats.new} sin atender`,
      };
    },
  }),

  defineTool({
    name: "schedule_visit",
    title: "Agendar visita",
    description:
      "Agenda una visita para una casa, genera su código de acceso de un solo " +
      "uso y arma el enlace para agregarla a Google Calendar. Úsala cuando un " +
      "residente pida que se autorice o se agende a alguien. Busca primero la " +
      "casa con search_house. Nunca inventes horario: si la persona no dio uno " +
      "claro, pregúntalo antes de agendar.",
    scope: "visits:write",
    readOnly: false,
    input: z.object({
      houseId: z
        .string()
        .min(1)
        .describe("El _id de la casa que recibe la visita, de search_house"),
      residentId: z
        .string()
        .optional()
        .describe("El _id del residente que invita, si lo tienes de search_resident"),
      visitorName: z.string().min(1).describe("El nombre de quien va a llegar"),
      visitorPhone: z
        .string()
        .optional()
        .describe("El teléfono de quien llega, si lo dieron"),
      scheduledStart: z
        .number()
        .describe("Cuándo empieza la ventana de acceso, en milisegundos desde 1970 (epoch ms)"),
      scheduledEnd: z
        .number()
        .describe("Cuándo termina la ventana de acceso, en milisegundos desde 1970 (epoch ms)"),
      notes: z
        .string()
        .optional()
        .describe("Contexto para el guardia: a qué va, si trae vehículo, etc."),
    }),
    run: async (args, context) => {
      const result = await context.convex.mutation(
        api.visits.scheduleForService,
        withService(
          {
            ...args,
            houseId: args.houseId as Id<"houses">,
            residentId: args.residentId as Id<"residents"> | undefined,
          },
          context,
        ),
      );

      return {
        text: `Visita agendada para ${args.visitorName}. Código de acceso: ${result.code}. Agregar a Google Calendar: ${result.calendarLink}`,
        data: result,
        summary: `${args.visitorName} · ${new Date(args.scheduledStart).toLocaleString("es-MX")}`,
      };
    },
  }),

  defineTool({
    name: "list_visits",
    title: "Ver la agenda de visitas",
    description:
      "Lista las visitas agendadas de hoy y los próximos siete días, opcionalmente " +
      "filtradas por estado. Úsala cuando te pregunten quién llega, qué visitas " +
      "hay agendadas o para confirmar que una ya quedó en la agenda.",
    scope: "visits:read",
    readOnly: true,
    input: z.object({
      status: z
        .enum(["authorized", "checked_in", "checked_out", "cancelled"])
        .optional()
        .describe("Déjalo vacío para ver todas las de los próximos 7 días"),
    }),
    run: async ({ status }, context) => {
      const now = Date.now();
      const visits = await context.convex.query(
        api.visits.agendaForService,
        withService(
          { from: now - 6 * 60 * 60 * 1000, to: now + 7 * 24 * 60 * 60 * 1000, status },
          context,
        ),
      );

      if (visits.length === 0) {
        return {
          text: "No hay visitas agendadas en los próximos días.",
          data: { visits: [] },
          summary: "sin visitas",
        };
      }

      return {
        text: JSON.stringify(visits, null, 2),
        data: { visits },
        summary: `${visits.length} visita(s) próximas`,
      };
    },
  }),

  defineTool({
    name: "check_in_visit",
    title: "Dar entrada a una visita",
    description:
      "Marca que una visita agendada ya entró, con el código de acceso que trae " +
      "quien llega a la caseta. Úsala SOLO cuando la persona ya está físicamente " +
      "en la entrada con su código. Si el código no existe o ya venció, dile a " +
      "la persona que se comunique con la casa que la invitó.",
    scope: "visits:write",
    readOnly: false,
    input: z.object({
      code: z.string().min(1).describe("El código de acceso que trae la visita"),
    }),
    run: async ({ code }, context) => {
      const result = await context.convex.mutation(
        api.visits.checkInForService,
        withService({ code }, context),
      );

      return result.alreadyCheckedIn
        ? {
            text: "Esa visita ya había entrado; no se duplicó el registro.",
            data: result,
            summary: "ya había entrado",
          }
        : {
            text: `Entrada registrada para ${result.visit.visitorName}.`,
            data: result,
            summary: result.visit.visitorName,
          };
    },
  }),

  defineTool({
    name: "check_out_visit",
    title: "Dar salida a una visita",
    description:
      "Marca que una visita ya salió, con su código de acceso. Úsala cuando la " +
      "persona se está retirando del fraccionamiento.",
    scope: "visits:write",
    readOnly: false,
    input: z.object({
      code: z.string().min(1).describe("El código de acceso que trae la visita"),
    }),
    run: async ({ code }, context) => {
      const result = await context.convex.mutation(
        api.visits.checkOutForService,
        withService({ code }, context),
      );

      return result.alreadyCheckedOut
        ? {
            text: "Esa visita ya había salido; no se duplicó el registro.",
            data: result,
            summary: "ya había salido",
          }
        : {
            text: "Salida registrada.",
            data: result,
            summary: "salida registrada",
          };
    },
  }),

  defineTool({
    name: "cancel_visit",
    title: "Cancelar visita",
    description:
      "Cancela una visita agendada que todavía no ha entrado. Úsala cuando el " +
      "residente avisa que ya no va a llegar o que se equivocó de fecha.",
    scope: "visits:write",
    readOnly: false,
    input: z.object({
      visitId: z.string().min(1).describe("El _id de la visita, de list_visits"),
    }),
    run: async ({ visitId }, context) => {
      await context.convex.mutation(
        api.visits.cancelForService,
        withService({ visitId: visitId as Id<"visits"> }, context),
      );
      return {
        text: "Visita cancelada.",
        data: { ok: true },
        summary: "cancelada",
      };
    },
  }),

  defineTool({
    name: "create_incident",
    title: "Abrir incidente",
    description:
      "Abre un incidente para que una persona le dé seguimiento. Úsala para " +
      "mantenimiento, seguridad o quejas que no se resuelven con una respuesta. " +
      PRIORITY_HINT +
      ". Después dile a quien reportó que ya quedó registrado.",
    scope: "incidents:write",
    readOnly: false,
    input: z.object({
      title: z
        .string()
        .min(1)
        .max(200)
        .describe("Una línea que se entienda sin abrir el incidente"),
      detail: z
        .string()
        .optional()
        .describe("El contexto que necesita quien lo tome para no volver a preguntar"),
      priority: z.enum(["low", "medium", "high"]).describe(PRIORITY_HINT),
      category: z
        .enum(["maintenance", "security", "complaint", "other"])
        .describe("De qué tipo es: mantenimiento, seguridad, queja u otro"),
      houseId: z
        .string()
        .optional()
        .describe("El _id de la casa involucrada, si aplica"),
      messageId: z
        .string()
        .optional()
        .describe("El _id del mensaje que lo originó, si viene de la bandeja"),
    }),
    run: async ({ title, detail, priority, category, houseId, messageId }, context) => {
      const { incidentId } = await context.convex.mutation(
        api.incidents.createForService,
        withService(
          {
            title,
            detail,
            priority,
            category,
            houseId: houseId as Id<"houses"> | undefined,
            messageId: messageId as Id<"messages"> | undefined,
          },
          context,
        ),
      );

      return {
        text: `Incidente abierto (${incidentId}): ${title}`,
        data: { incidentId, title, priority, category },
        summary: `${priority} · ${category} · ${title}`,
      };
    },
  }),

  defineTool({
    name: "list_incidents",
    title: "Ver los incidentes",
    description:
      "Lista los incidentes, opcionalmente filtrados por estado. Úsala cuando " +
      "te pregunten qué está pendiente o en qué va algo.",
    scope: "incidents:read",
    readOnly: true,
    input: z.object({
      status: z
        .enum(["pending", "in_progress", "done"])
        .optional()
        .describe("Déjalo vacío para ver todos"),
    }),
    run: async ({ status }, context) => {
      const incidents = await context.convex.query(
        api.incidents.listForService,
        withService({ status }, context),
      );

      if (incidents.length === 0) {
        return {
          text: status
            ? `No hay incidentes en estado "${status}".`
            : "No hay incidentes abiertos.",
          data: { incidents: [] },
          summary: "sin incidentes",
        };
      }

      return {
        text: JSON.stringify(incidents, null, 2),
        data: { incidents },
        summary: `${incidents.length} incidente(s)`,
      };
    },
  }),

  defineTool({
    name: "update_incident_status",
    title: "Mover un incidente",
    description:
      "Cambia el estado de un incidente: pending, in_progress o done. Úsala " +
      "cuando alguien te diga que ya lo tomó o que ya quedó resuelto. Borrar un " +
      "incidente no se puede: eso lo hace una persona.",
    scope: "incidents:write",
    readOnly: false,
    input: z.object({
      incidentId: z.string().min(1).describe("El _id del incidente"),
      status: z
        .enum(["pending", "in_progress", "done"])
        .describe("El estado nuevo"),
    }),
    run: async ({ incidentId, status }, context) => {
      await context.convex.mutation(
        api.incidents.setStatusForService,
        withService(
          { incidentId: incidentId as Id<"incidents">, status },
          context,
        ),
      );
      return {
        text: `Incidente movido a ${status}.`,
        data: { incidentId, status },
        summary: `→ ${status}`,
      };
    },
  }),
];

export function toolByName(name: string): Tool | undefined {
  return TOOLS.find((tool) => tool.name === name);
}

/** Las herramientas que una credencial puede usar, según sus permisos. */
export function toolsFor(scopes: readonly string[] | "all"): Tool[] {
  if (scopes === "all") return TOOLS;
  return TOOLS.filter((tool) => scopes.includes(tool.scope));
}

// --- Conversión del esquema de entrada al formato que espera Gemini --------

type JsonSchemaNode = {
  type?: string;
  properties?: Record<string, JsonSchemaNode>;
  items?: JsonSchemaNode;
  required?: string[];
  enum?: unknown[];
  description?: string;
};

/**
 * Gemini no habla JSON Schema tal cual: quiere el mismo subconjunto de OpenAPI
 * de siempre, pero con los `type` en mayúsculas ("OBJECT", "STRING"...) en vez
 * de minúsculas, y sin `$schema` ni `additionalProperties`. Esta es la única
 * diferencia real de contrato entre proveedores en todo este archivo — el
 * resto de `defineTool` es agnóstico a quién termine leyendo el esquema.
 */
const JSON_SCHEMA_TYPE_TO_GEMINI: Record<string, string> = {
  object: "OBJECT",
  string: "STRING",
  number: "NUMBER",
  integer: "INTEGER",
  boolean: "BOOLEAN",
  array: "ARRAY",
};

function toGeminiSchema(node: JsonSchemaNode): Record<string, unknown> {
  const out: Record<string, unknown> = {};

  if (typeof node.type === "string") {
    out.type = JSON_SCHEMA_TYPE_TO_GEMINI[node.type] ?? node.type.toUpperCase();
  }
  if (node.description) out.description = node.description;
  if (node.enum) out.enum = node.enum;
  if (node.required) out.required = node.required;
  if (node.properties) {
    out.properties = Object.fromEntries(
      Object.entries(node.properties).map(([key, value]) => [
        key,
        toGeminiSchema(value),
      ]),
    );
  }
  if (node.items) out.items = toGeminiSchema(node.items);

  return out;
}

/** Las mismas herramientas, con la forma que espera la API de Gemini. */
export function toGeminiTools(tools: Tool[] = TOOLS): GeminiToolSchema[] {
  return tools.map((tool) => {
    const generated = z.toJSONSchema(tool.input) as JsonSchemaNode;
    return {
      name: tool.name,
      description: tool.description,
      parameters: toGeminiSchema(generated),
    };
  });
}

export async function runTool(
  name: string,
  args: unknown,
  context: ToolContext,
): Promise<ToolResult> {
  const tool = toolByName(name);
  if (tool === undefined) {
    return {
      text: `No existe la herramienta "${name}".`,
      summary: "herramienta inexistente",
    };
  }

  const scopes = context.credentials.scopes;
  if (scopes !== undefined && !scopes.includes(tool.scope)) {
    return {
      text: `Esta credencial no trae el permiso "${tool.scope}", así que no puedo usar ${name}.`,
      summary: "sin permiso",
    };
  }

  return tool.run(args, context);
}
