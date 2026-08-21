import { z } from "zod";
import type { GeminiToolSchema } from "./llm";

/**
 * El paso barato antes del caro.
 *
 * Flash decide qué es cada mensaje por centavos, y solo lo que amerita llega al
 * agente que conversa. Gastar el modelo grande en clasificar es tirar dinero,
 * y es el error más común cuando alguien conecta su primer agente.
 */
export const CATEGORIES = [
  "complaint",
  "rule_question",
  "dues_question",
  "visit_request",
  "spam",
  "other",
] as const;

export const Classification = z.object({
  category: z.enum(CATEGORIES),
  reason: z.string().min(1),
  suggestedReply: z.string(),
  /** 0 a 1. Por debajo del umbral, el mensaje se queda para una persona. */
  confidence: z.number().min(0).max(1),
});

export type Classification = z.infer<typeof Classification>;

/**
 * Debajo de esto no se autoclasifica: se marca y lo ve una persona.
 *
 * Un clasificador que nunca duda es un clasificador que se equivoca en
 * silencio, y una queja de seguridad archivada como duda de reglamento le
 * cuesta la confianza de un fraccionamiento entero.
 */
export const CONFIDENCE_FLOOR = 0.6;

export const SYSTEM_PROMPT = `Clasificas mensajes que le llegan a la administración de un fraccionamiento privado en México.

· complaint: queja de mantenimiento, seguridad, ruido o un vecino.
· rule_question: duda sobre el reglamento interno (mascotas, áreas comunes, horarios, obras).
· dues_question: duda sobre cuotas de mantenimiento (cuánto debe, cuándo se paga, cómo pagar).
· visit_request: pide agendar, autorizar o preguntar por una visita.
· spam: publicidad, fraude o mensaje automático.
· other: cualquier otra cosa.

Reglas:
· reason: una frase corta, en español, de por qué lo clasificaste así.
· suggestedReply: la respuesta que le mandarías, en español, de usted, máximo
  tres frases. Nunca inventes montos de cuota, folios ni horarios de visita. Si
  es spam, deja suggestedReply en cadena vacía.
· confidence: qué tan seguro estás, de 0 a 1. Sé honesto: un mensaje ambiguo
  con confianza 0.4 se le pasa a una persona, y eso está bien. Inflar la
  confianza es lo único que no se te perdona.`;

/**
 * La salida estructurada se pide con una función forzada, no con "devuelve
 * solo JSON".
 *
 * Pedirlo en prosa funciona el 95% de las veces y el 5% restante llega un
 * ```json de adorno que revienta el parseo en producción. Con
 * `toolConfig.functionCallingConfig.mode: "ANY"`, la API garantiza la forma.
 */
export const CLASSIFY_FUNCTION = "registrar_clasificacion";

export const CLASSIFY_TOOL: GeminiToolSchema = {
  name: CLASSIFY_FUNCTION,
  description: "Registra la clasificación del mensaje.",
  parameters: {
    type: "OBJECT",
    properties: {
      category: {
        type: "STRING",
        enum: [...CATEGORIES],
        description: "La categoría del mensaje.",
      },
      reason: {
        type: "STRING",
        description: "Una frase corta, en español, de por qué es esa categoría.",
      },
      suggestedReply: {
        type: "STRING",
        description:
          "La respuesta sugerida, en español y de usted. Cadena vacía si es spam.",
      },
      confidence: {
        type: "NUMBER",
        description: "Qué tan seguro estás, de 0 a 1.",
      },
    },
    required: ["category", "reason", "suggestedReply", "confidence"],
  },
};

export function userPrompt(message: {
  channel: string;
  sender: string;
  body: string;
}): string {
  return `Canal: ${message.channel}\nDe: ${message.sender}\n\n${message.body}`;
}
