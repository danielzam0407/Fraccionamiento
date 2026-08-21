/**
 * Firma de los webhooks.
 *
 * Dos decisiones que valen la pena explicar en una junta:
 *
 * **1. El secreto no se guarda: se deriva.** Cada fraccionamiento tiene un
 * `webhookId` público (va en la URL) y su secreto es
 * `HMAC(WEBHOOK_MASTER_KEY, webhookId)`. Así, una copia de la base de datos no
 * trae secretos de webhook de nadie, y rotar el secreto de un fraccionamiento
 * es generarle otro `webhookId`. La llave maestra vive solo en el entorno de
 * Convex.
 *
 * **2. La firma cubre la hora, no solo el cuerpo.** Se firma
 * `timestamp.cuerpo`, igual que Stripe. Sin la hora adentro, cualquiera que
 * haya visto pasar una petición válida puede reenviarla mañana, tal cual, y el
 * sistema la acepta: la firma sigue siendo correcta. Con la hora adentro, la
 * repetición se cae sola pasados cinco minutos.
 */

/** Cuánto se tolera de diferencia de reloj entre el proveedor y nosotros. */
export const TIMESTAMP_TOLERANCE_MS = 5 * 60 * 1000;

const encoder = new TextEncoder();

async function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
}

async function hmacHex(secret: string, payload: string): Promise<string> {
  const signature = await crypto.subtle.sign(
    "HMAC",
    await hmacKey(secret),
    encoder.encode(payload),
  );
  return toHex(new Uint8Array(signature));
}

export function toHex(bytes: Uint8Array): string {
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

/** El secreto de firma de un fraccionamiento, derivado de la llave maestra. */
export async function deriveWebhookSecret(
  masterKey: string,
  webhookId: string,
): Promise<string> {
  return hmacHex(masterKey, `webhook:${webhookId}`);
}

/** Lo que va en el encabezado `x-signature`. */
export async function signPayload(
  secret: string,
  timestampMs: number,
  rawBody: string,
): Promise<string> {
  return `sha256=${await hmacHex(secret, `${timestampMs}.${rawBody}`)}`;
}

export type VerifyResult =
  | { ok: true }
  | { ok: false; reason: string; status: 400 | 401 };

/**
 * Verifica firma y frescura. Devuelve el motivo exacto para el log, y hacia
 * afuera se contesta siempre lo mismo: 401 sin detalles.
 */
export async function verifySignature(input: {
  secret: string;
  header: string | null;
  timestampHeader: string | null;
  rawBody: string;
  now: number;
}): Promise<VerifyResult> {
  if (!input.header) {
    return { ok: false, reason: "sin encabezado x-signature", status: 401 };
  }
  if (!input.timestampHeader) {
    return { ok: false, reason: "sin encabezado x-timestamp", status: 400 };
  }

  const timestamp = Number(input.timestampHeader);
  if (!Number.isFinite(timestamp)) {
    return { ok: false, reason: "x-timestamp no es un número", status: 400 };
  }
  if (Math.abs(input.now - timestamp) > TIMESTAMP_TOLERANCE_MS) {
    return {
      ok: false,
      reason: "la petición trae más de cinco minutos de vieja",
      status: 400,
    };
  }

  const expected = await signPayload(input.secret, timestamp, input.rawBody);
  return constantTimeEquals(expected, input.header)
    ? { ok: true }
    : { ok: false, reason: "la firma no coincide", status: 401 };
}

/** Igual que en `principal.ts`: sin rendirse en el primer byte distinto. */
export function constantTimeEquals(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

/** SHA-256 en hexadecimal. Es como se guardan las llaves de API. */
export async function sha256Hex(value: string): Promise<string> {
  const digest = await crypto.subtle.digest("SHA-256", encoder.encode(value));
  return toHex(new Uint8Array(digest));
}
