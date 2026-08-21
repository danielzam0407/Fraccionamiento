/**
 * ¿Está disponible el modelo, sí o no?
 *
 * Existe porque «el agente no contesta» tiene tres causas muy distintas —falta
 * la llave, la llave no sirve, se acabó el cupo del día— y en la consola de
 * Google se ven igual de rápido que aquí, pero aquí lo ve quien está usando el
 * producto y no quien lo programó.
 *
 * La sonda es una petición de **un token** a Gemini Flash: cuesta millonésimas
 * de dólar y el resultado se guarda cinco minutos, así que abrir Ajustes veinte
 * veces son cero llamadas extra.
 */
import { DEFAULT_CLASSIFIER_MODEL } from "@/convex/lib/models";

export type EstadoModelo = {
  ok: boolean;
  estado: "listo" | "sin-llave" | "llave-invalida" | "cupo-agotado" | "error";
  mensaje: string;
  /** Qué hacer al respecto, en una línea. */
  arreglo: string;
};

const CACHE_MS = 5 * 60 * 1000;
let cache: { at: number; valor: EstadoModelo } | null = null;

export async function estadoDelModelo(): Promise<EstadoModelo> {
  if (cache !== null && Date.now() - cache.at < CACHE_MS) return cache.valor;

  const valor = await sondear();
  cache = { at: Date.now(), valor };
  return valor;
}

async function sondear(): Promise<EstadoModelo> {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    return {
      ok: false,
      estado: "sin-llave",
      mensaje: "No hay llave de Gemini configurada.",
      arreglo: "Pon GEMINI_API_KEY en .env.local y en el entorno de Convex.",
    };
  }

  try {
    const response = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${DEFAULT_CLASSIFIER_MODEL}:generateContent?key=${apiKey}`,
      {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          contents: [{ role: "user", parts: [{ text: "ok" }] }],
          generationConfig: { maxOutputTokens: 1 },
        }),
        signal: AbortSignal.timeout(8000),
      },
    );

    if (response.ok) {
      return {
        ok: true,
        estado: "listo",
        mensaje: "El modelo contesta.",
        arreglo: "",
      };
    }

    const detalle = await response.text();

    if (/RESOURCE_EXHAUSTED|\bquota\b/i.test(detalle)) {
      return {
        ok: false,
        estado: "cupo-agotado",
        mensaje: "La llave es válida, pero se acabó el cupo gratuito de hoy.",
        arreglo:
          "Se resetea solo, o activa facturación en aistudio.google.com para subir el límite. Mientras tanto, la bandeja clasifica por reglas.",
      };
    }
    if (response.status === 400 || response.status === 403) {
      return {
        ok: false,
        estado: "llave-invalida",
        mensaje: "Google no reconoce esa llave.",
        arreglo: "Genera otra en aistudio.google.com/apikey y cámbiala en los dos entornos.",
      };
    }

    return {
      ok: false,
      estado: "error",
      mensaje: `La API contestó ${response.status}.`,
      arreglo: detalle.slice(0, 160),
    };
  } catch (error) {
    return {
      ok: false,
      estado: "error",
      mensaje: "No se pudo llegar a la API de Gemini.",
      arreglo: (error as Error).message,
    };
  }
}
