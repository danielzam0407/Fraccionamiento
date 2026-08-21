/**
 * Identificadores del espacio de trabajo.
 *
 * Un "workspace" es el inquilino: un fraccionamiento. Todo lo que se guarda
 * lleva su `orgId` y ninguna consulta cruza esa frontera. Hay dos formas de
 * tenerlo:
 *
 *   · Organización de Clerk  → `org_2abc...`  (la administración, con roles)
 *   · Espacio personal       → `user:user_2abc...`
 *
 * El espacio personal existe porque nadie crea una organización para probar un
 * producto. Se registra, entra y ya tiene dónde trabajar; el día que invita a
 * alguien, Clerk crea la organización y el espacio deja de ser personal.
 */

/** El espacio personal de una persona, cuando no está dentro de una organización. */
export function personalWorkspace(userId: string): string {
  return `user:${userId}`;
}

export function isPersonalWorkspace(orgId: string): boolean {
  return orgId.startsWith("user:");
}

/**
 * El mes al que pertenece un instante, en horario de la Ciudad de México.
 *
 * El presupuesto se corta por mes natural y quien lo lee está en México: si se
 * usara UTC, todo lo que pase después de las 6 de la tarde del último día del
 * mes caería en el mes siguiente y el corte no cuadraría con el estado de
 * cuenta.
 */
export function monthKey(at: number): string {
  return mexicoCityParts(at).slice(0, 7);
}

/** El día al que pertenece un instante, en horario de la Ciudad de México. */
export function dayKey(at: number): string {
  return mexicoCityParts(at);
}

function mexicoCityParts(at: number): string {
  // `en-CA` da directo el formato AAAA-MM-DD; el resto de los locales obligan
  // a rearmar la cadena a mano.
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Mexico_City",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(at));
}
