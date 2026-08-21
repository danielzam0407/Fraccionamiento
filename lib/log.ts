/**
 * Registro estructurado.
 *
 * Una línea de JSON por evento, con `requestId`, `orgId` y duración. Suena a
 * exageración hasta la primera vez que la administración escribe «el agente no
 * contestó a las 3 de la tarde»: con `console.log("error", e)` no hay forma de
 * encontrar esa petición, y con esto es un filtro.
 *
 * No manda nada a ningún lado todavía: escribe a stdout, que es lo que
 * recogen Vercel, Axiom o Datadog. Enchufar Sentry es cambiar `emit`.
 */
export type LogLevel = "info" | "warn" | "error";

export type LogFields = {
  requestId?: string;
  orgId?: string;
  actor?: string;
  route?: string;
  durationMs?: number;
  status?: number;
  [key: string]: unknown;
};

function emit(level: LogLevel, message: string, fields: LogFields): void {
  const line = JSON.stringify({
    level,
    message,
    at: new Date().toISOString(),
    ...fields,
  });

  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.log(line);
}

export const log = {
  info: (message: string, fields: LogFields = {}) => emit("info", message, fields),
  warn: (message: string, fields: LogFields = {}) => emit("warn", message, fields),
  error: (message: string, fields: LogFields = {}) => emit("error", message, fields),
};

/**
 * Un identificador por petición, que también se devuelve en el encabezado
 * `x-request-id`. Es lo que se le pide a alguien cuando reporta un problema.
 */
export function requestId(request: Request): string {
  return (
    request.headers.get("x-request-id") ??
    globalThis.crypto.randomUUID().slice(0, 8)
  );
}

/** Mide cuánto tardó algo, para que la latencia sea un dato y no una impresión. */
export function stopwatch(): () => number {
  const started = Date.now();
  return () => Date.now() - started;
}
