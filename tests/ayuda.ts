import { convexTest } from "convex-test";
import schema from "@/convex/schema";
import type { ServiceCredentials } from "@/convex/lib/principal";

/**
 * Lo que comparten todas las pruebas.
 *
 * `convex-test` corre las funciones de verdad —con sus guardas, sus índices y
 * sus transacciones— contra una base en memoria. O sea que estas pruebas fallan
 * por las mismas razones por las que fallaría producción, que es el único tipo
 * de prueba que sirve de algo.
 */
export const SERVICE_TOKEN = "token-de-servicio-para-pruebas-0123456789";

/**
 * `import.meta.glob` es de Vite: le entrega a convex-test todos los módulos del
 * backend. Va aquí y no en cada archivo porque la ruta es relativa a quien lo
 * escribe.
 */
const modules = import.meta.glob("../convex/**/*.ts");

export function backend() {
  process.env.SERVICE_TOKEN = SERVICE_TOKEN;
  process.env.WEBHOOK_MASTER_KEY = "llave-maestra-de-pruebas-0123456789abcdef";
  return convexTest(schema, modules);
}

/** Una persona con sesión, dentro de una organización (un fraccionamiento). */
export function persona(userId: string, orgId?: string) {
  return {
    subject: userId,
    issuer: "https://pruebas.clerk.accounts.dev",
    name: `Persona ${userId}`,
    ...(orgId ? { org_id: orgId } : {}),
  };
}

/** Credenciales de servicio, como las arma el servidor de Next. */
export function servicio(
  orgId: string,
  scopes?: string[],
): ServiceCredentials {
  return {
    token: SERVICE_TOKEN,
    orgId,
    actor: { kind: "api_key", id: "llave-1", label: "llave de pruebas" },
    scopes,
  };
}
