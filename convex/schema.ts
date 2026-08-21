import { defineSchema, defineTable } from "convex/server";
import { v } from "convex/values";

/**
 * El esquema.
 *
 * Dos reglas que se cumplen sin excepción y que hay que respetar al agregar
 * cualquier tabla:
 *
 *  1. **Toda fila lleva `orgId`.** Es el inquilino: un espacio de trabajo es un
 *     fraccionamiento. No existe una tabla global ni una consulta que cruce esa
 *     frontera.
 *  2. **Todo índice empieza por `orgId`.** Si un índice no arranca ahí, tarde o
 *     temprano alguien lo usa sin filtrar y se lleva datos de otro
 *     fraccionamiento.
 *
 * Las funciones que exponen estas tablas están en `convex/*.ts` y todas pasan
 * por una guarda de `convex/lib/principal.ts`: o hay sesión de Clerk, o hay
 * token de servicio. Ninguna función pública queda abierta.
 */

export const channel = v.union(
  v.literal("whatsapp"),
  v.literal("web"),
  v.literal("email"),
);

export const messageStatus = v.union(
  v.literal("new"),
  v.literal("classified"),
  v.literal("answered"),
  v.literal("archived"),
);

/**
 * De qué trata un mensaje de un residente. No es el catálogo genérico de un
 * negocio: son las cinco cosas por las que de verdad escribe alguien que vive
 * en el fraccionamiento.
 */
export const category = v.union(
  v.literal("complaint"), // queja: mantenimiento, seguridad, ruido, un vecino
  v.literal("rule_question"), // duda de reglamento
  v.literal("dues_question"), // duda de cuota: cuánto debo, cuándo se paga
  v.literal("visit_request"), // pide que se agende o autorice una visita
  v.literal("spam"),
  v.literal("other"),
);

export const incidentStatus = v.union(
  v.literal("pending"),
  v.literal("in_progress"),
  v.literal("done"),
);

export const incidentCategory = v.union(
  v.literal("maintenance"),
  v.literal("security"),
  v.literal("complaint"),
  v.literal("other"),
);

export const priority = v.union(
  v.literal("low"),
  v.literal("medium"),
  v.literal("high"),
);

export const visitStatus = v.union(
  v.literal("pending"),
  v.literal("authorized"),
  v.literal("checked_in"),
  v.literal("checked_out"),
  v.literal("cancelled"),
  v.literal("expired"),
);

/** Quién hizo algo. Un agente que opera el negocio deja rastro con nombre. */
export const actor = v.object({
  kind: v.union(
    v.literal("user"),
    v.literal("agent"),
    v.literal("api_key"),
    v.literal("system"),
  ),
  id: v.string(),
  label: v.string(),
});

export default defineSchema({
  /**
   * Lo que cada fraccionamiento decide por su cuenta: cuánto puede gastar al
   * mes, si clasifica solo, y con qué modelos. Se crea solo la primera vez que
   * alguien entra (`workspaces.ensure`).
   */
  workspaces: defineTable({
    orgId: v.string(),
    displayName: v.string(),
    /** Tope de gasto mensual en USD. En 0, el agente no corre. */
    monthlyBudgetUsd: v.number(),
    /** Clasificar solo lo que entra por webhook, o dejarlo para una persona. */
    autoClassify: v.boolean(),
    /** Ruta pública del webhook. Se rota generando otra. */
    webhookId: v.string(),
    agentModel: v.optional(v.string()),
    classifierModel: v.optional(v.string()),
    createdBy: v.string(),
  })
    .index("by_org", ["orgId"])
    .index("by_webhook", ["webhookId"]),

  /**
   * Llaves de máquina. Es lo que un fraccionamiento pega en su propio agente
   * para operar por MCP: caseta automatizada, un chatbot en su sitio, lo que
   * sea.
   *
   * Del secreto solo se guarda el SHA-256: si alguien se lleva la base, no se
   * lleva las llaves. `prefix` son los primeros caracteres, para que en pantalla
   * se distinga una de otra sin poder reconstruirla.
   */
  apiKeys: defineTable({
    orgId: v.string(),
    name: v.string(),
    prefix: v.string(),
    hash: v.string(),
    scopes: v.array(v.string()),
    createdBy: v.string(),
    lastUsedAt: v.optional(v.number()),
    revokedAt: v.optional(v.number()),
    expiresAt: v.optional(v.number()),
  })
    .index("by_hash", ["hash"])
    .index("by_org", ["orgId"]),

  /** Una casa o domicilio del fraccionamiento. */
  houses: defineTable({
    orgId: v.string(),
    /** Ej. "Privada Roble 12" o "Manzana 3, Casa 8". */
    address: v.string(),
    section: v.optional(v.string()),
    notes: v.optional(v.string()),
    createdBy: v.string(),
  }).index("by_org", ["orgId"]),

  residents: defineTable({
    orgId: v.string(),
    name: v.string(),
    /** Como lo escribió una persona: "+52 477 123 4567". */
    phone: v.string(),
    /** Solo dígitos. Es lo que se indexa: nadie teclea los espacios igual. */
    phoneDigits: v.string(),
    email: v.optional(v.string()),
    houseId: v.optional(v.id("houses")),
    notes: v.optional(v.string()),
    createdBy: v.string(),
  })
    .index("by_org", ["orgId"])
    .index("by_org_phone", ["orgId", "phoneDigits"])
    .index("by_org_house", ["orgId", "houseId"])
    // Búsqueda de texto de verdad. Antes esto era traerse la tabla completa y
    // filtrarla en memoria: con 200 residentes se nota poco y con 5 000 se cae.
    .searchIndex("search_name", {
      searchField: "name",
      filterFields: ["orgId"],
    }),

  messages: defineTable({
    orgId: v.string(),
    channel,
    sender: v.string(),
    body: v.string(),
    status: messageStatus,
    category: v.optional(category),
    reason: v.optional(v.string()),
    suggestedReply: v.optional(v.string()),
    /**
     * Quién decidió la categoría. `rules` es el triage de respaldo, el que corre
     * cuando el modelo no está disponible. Se guarda y se enseña porque una
     * clasificación hecha por una lista de palabras no puede parecer trabajo del
     * modelo: quien la lee tiene que saber cuánto confiarle.
     */
    classifiedBy: v.optional(v.union(v.literal("model"), v.literal("rules"))),
    reply: v.optional(v.string()),
    answeredBy: v.optional(actor),
    answeredAt: v.optional(v.number()),
    classifiedAt: v.optional(v.number()),
    /** Intentos de clasificación automática. Corta el reintento infinito. */
    classifyAttempts: v.optional(v.number()),
    classifyError: v.optional(v.string()),
    residentId: v.optional(v.id("residents")),
  })
    .index("by_org", ["orgId"])
    .index("by_org_status", ["orgId", "status"]),

  /**
   * Una visita agendada. Es el corazón de "la agenda conectada a un
   * calendario": vive en Convex (reactiva, es lo que pinta `/visitas`) y trae
   * un enlace de un clic para agregarla al Google Calendar de quien la recibe.
   */
  visits: defineTable({
    orgId: v.string(),
    houseId: v.id("houses"),
    residentId: v.optional(v.id("residents")),
    visitorName: v.string(),
    visitorPhone: v.optional(v.string()),
    /** Token de un solo uso que valida el guardia en caseta. No es el `_id`. */
    code: v.string(),
    scheduledStart: v.number(),
    scheduledEnd: v.number(),
    status: visitStatus,
    /** "Agregar a Google Calendar", sin OAuth: ver convex/lib/calendar.ts. */
    calendarLink: v.optional(v.string()),
    notes: v.optional(v.string()),
    createdBy: actor,
    checkedInBy: v.optional(actor),
    checkedInAt: v.optional(v.number()),
    checkedOutBy: v.optional(actor),
    checkedOutAt: v.optional(v.number()),
    cancelledAt: v.optional(v.number()),
  })
    .index("by_org", ["orgId"])
    .index("by_org_status", ["orgId", "status"])
    .index("by_org_code", ["orgId", "code"])
    .index("by_org_house", ["orgId", "houseId"]),

  incidents: defineTable({
    orgId: v.string(),
    title: v.string(),
    detail: v.optional(v.string()),
    status: incidentStatus,
    priority,
    category: incidentCategory,
    createdBy: actor,
    messageId: v.optional(v.id("messages")),
    houseId: v.optional(v.id("houses")),
    closedAt: v.optional(v.number()),
  })
    .index("by_org", ["orgId"])
    .index("by_org_status", ["orgId", "status"]),

  /**
   * El hilo del chat. Se guarda el turno completo —incluidas las herramientas
   * que usó el agente— para que al recargar la página no se pierda el rastro de
   * qué hizo y por qué.
   */
  chatMessages: defineTable({
    orgId: v.string(),
    userId: v.string(),
    role: v.union(v.literal("user"), v.literal("assistant")),
    body: v.string(),
    toolCalls: v.optional(
      v.array(
        v.object({
          name: v.string(),
          summary: v.string(),
          ok: v.boolean(),
        }),
      ),
    ),
    costUsd: v.optional(v.number()),
  }).index("by_org_user", ["orgId", "userId"]),

  /**
   * Idempotencia del webhook: el mismo `eventId` dos veces deja un solo mensaje.
   * Todos los proveedores reintentan; sin esto, un residente recibe la
   * respuesta dos veces.
   */
  webhookEvents: defineTable({
    orgId: v.string(),
    eventId: v.string(),
    messageId: v.optional(v.id("messages")),
  }).index("by_org_event", ["orgId", "eventId"]),

  /**
   * Cubeta de fichas (token bucket) por clave. Se guarda en Convex y no en
   * memoria porque las mutations son transaccionales: dos peticiones en
   * paralelo no pueden gastar la misma ficha.
   */
  rateLimits: defineTable({
    key: v.string(),
    tokens: v.number(),
    updatedAt: v.number(),
  }).index("by_key", ["key"]),

  /** Una fila por llamada al modelo. Es el detalle que respalda la factura. */
  usage: defineTable({
    orgId: v.string(),
    userId: v.string(),
    kind: v.union(
      v.literal("agent"),
      v.literal("classifier"),
      v.literal("voice"),
    ),
    model: v.string(),
    inputTokens: v.number(),
    outputTokens: v.number(),
    cacheReadTokens: v.number(),
    cacheWriteTokens: v.number(),
    costUsd: v.number(),
    day: v.string(),
  })
    .index("by_org", ["orgId"])
    .index("by_org_day", ["orgId", "day"]),

  /**
   * El acumulado por mes. Existe para que revisar el presupuesto antes de cada
   * llamada sea leer una fila y no sumar veinte mil: si el guardián del gasto
   * es caro, se termina quitando.
   */
  usageRollups: defineTable({
    orgId: v.string(),
    month: v.string(),
    calls: v.number(),
    inputTokens: v.number(),
    outputTokens: v.number(),
    costUsd: v.number(),
  }).index("by_org_month", ["orgId", "month"]),

  /**
   * Quién hizo qué. Es lo primero que pide un fraccionamiento cuando se entera
   * de que un agente puede tocar sus datos, y lo único que permite contestar
   * «¿quién autorizó esta visita?» tres meses después.
   */
  auditLog: defineTable({
    orgId: v.string(),
    actor,
    action: v.string(),
    target: v.optional(v.string()),
    detail: v.optional(v.string()),
    ok: v.boolean(),
  }).index("by_org", ["orgId"]),
});
