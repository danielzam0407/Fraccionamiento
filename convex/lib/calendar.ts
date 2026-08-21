/**
 * El enlace "Agregar a Google Calendar".
 *
 * No es una integración por OAuth: es la URL pública que ya usa medio internet
 * para precargar un evento en el Google Calendar de quien la abre —residente o
 * guardia—, sin pedirle llave ni permiso a nadie. Cero infraestructura, cero
 * tokens que guardar y rotar.
 *
 * La sincronización de verdad —un calendario compartido de la caseta que se
 * actualiza solo cuando se cancela o se mueve una visita— necesita OAuth por
 * fraccionamiento y queda anotada en OPERACION.md como el siguiente paso, no
 * como algo que esta versión finge tener.
 */
const GOOGLE_CALENDAR_BASE = "https://calendar.google.com/calendar/render";

/** AAAAMMDDTHHMMSSZ, el formato que espera el parámetro `dates` de Google. */
function toGoogleDate(atMs: number): string {
  return new Date(atMs).toISOString().replace(/[-:]/g, "").split(".")[0] + "Z";
}

export function googleCalendarLink(input: {
  title: string;
  description: string;
  location?: string;
  startMs: number;
  endMs: number;
}): string {
  const params = new URLSearchParams({
    action: "TEMPLATE",
    text: input.title,
    dates: `${toGoogleDate(input.startMs)}/${toGoogleDate(input.endMs)}`,
    details: input.description,
  });
  if (input.location) params.set("location", input.location);

  return `${GOOGLE_CALENDAR_BASE}?${params.toString()}`;
}
