/**
 * Qué modelo hace qué trabajo.
 *
 * Regla de la casa: el id vive en una variable de entorno o en esta lista,
 * nunca escrito a mano en veinte archivos. Cambiar de modelo tiene que ser una
 * línea, no un find-and-replace con miedo.
 *
 * Los dos roles usan Gemini 3.7 Flash por default: es rápido, aguanta tool
 * calling y tiene tier gratuito de verdad, así que ni el agente que conversa
 * con residentes ni el clasificador que corre en cada mensaje dependen de que
 * a alguien no se le haya acabado un saldo prepago.
 */
export const DEFAULT_AGENT_MODEL = "gemini-3.7-flash";
export const DEFAULT_CLASSIFIER_MODEL = "gemini-3.7-flash";

/** Los que se ofrecen en Ajustes. La lista corta, no el catálogo entero. */
export const SELECTABLE_MODELS = [
  {
    id: "gemini-3.7-flash",
    label: "Gemini 3.7 Flash — el de diario",
    para: "conversar con residentes, clasificar, usar herramientas",
  },
  {
    id: "gemini-3.1-pro",
    label: "Gemini 3.1 Pro — el que piensa más",
    para: "cuando Flash se atora en algo difícil",
  },
] as const;

export function isKnownModel(id: string): boolean {
  return SELECTABLE_MODELS.some((model) => model.id === id);
}
