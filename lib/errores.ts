/**
 * Traduce un error de Convex a algo que una persona pueda leer.
 *
 * Convex envuelve lo que lanza el servidor en un texto con id de petición,
 * "Server Error" y un pedazo de traza. Enseñar eso tal cual en pantalla es
 * pedirle a quien usa el producto que interprete un stack trace. Aquí se saca
 * el mensaje que sí se escribió para alguien —los `AccessError` de
 * `convex/lib/principal.ts`— y lo demás se resume.
 */
export function mensajeDeError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error);

  const conocido = raw.match(
    /Uncaught (?:AccessError|ConvexError|Error):\s*([^\n]+)/,
  );
  if (conocido) {
    // Convex le pega la posición del handler al final: "mensaje at handler (...)".
    return conocido[1].replace(/\s+at\s+\S+\s*\(.*$/, "").trim();
  }

  if (raw.includes("Server Error")) {
    return "Algo falló del lado del servidor. Vuelve a intentar; si sigue, revisa la consola de Convex.";
  }

  return explicarErrorDelModelo(raw);
}

/**
 * Traduce un error de la API de Gemini a algo accionable.
 *
 * Enseñarle `429 {"error":{"code":429,"status":"RESOURCE_EXHAUSTED"...}}` a
 * quien está usando el producto es dejarle a él el trabajo de traducir. Y
 * peor: parece que el sistema se rompió, cuando lo que pasa es que se acabó el
 * cupo del tier gratuito de hoy — que no es lo mismo que quedarse sin saldo:
 * este se resetea solo.
 */
export function explicarErrorDelModelo(detalle: string): string {
  if (/RESOURCE_EXHAUSTED|\bquota\b|\b429\b/i.test(detalle)) {
    return "Se acabó el cupo gratuito de Gemini por ahora — se resetea solo, o puedes activar facturación en aistudio.google.com para subir el límite. La bandeja sigue clasificando por reglas y el resto de la app funciona igual.";
  }
  if (/API_KEY_INVALID|API key not valid|PERMISSION_DENIED|\b403\b/i.test(detalle)) {
    return "Google no reconoce esa llave. Revisa GEMINI_API_KEY en .env.local y en el entorno de Convex.";
  }
  if (/UNAVAILABLE|\b5\d\d\b/i.test(detalle)) {
    return "La API de Gemini está saturada en este momento. Vuelve a intentar en un minuto.";
  }
  return detalle;
}
