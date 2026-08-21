import { z } from "zod";

/**
 * El entorno, revisado una vez y de frente.
 *
 * Sin esto, una variable que falta se manifiesta como `undefined` a las tres
 * capas de profundidad: un 500 en producción con un mensaje que no dice nada.
 * Aquí se revisa al primer uso y el error dice exactamente qué falta y con qué
 * comando se arregla.
 *
 * Se valida de forma perezosa a propósito. Hacerlo al importar el módulo revienta
 * `next build` en cualquier máquina que no tenga las llaves —CI, por ejemplo—
 * aunque el build no las necesite.
 */
const Server = z.object({
  NEXT_PUBLIC_CONVEX_URL: z
    .string()
    .url("Corre `bunx convex dev` una vez: él la escribe."),
  CLERK_SECRET_KEY: z
    .string()
    .min(1, "Corre `npx clerk@latest init` o cópiala del panel de Clerk."),
  GEMINI_API_KEY: z
    .string()
    .min(20, "Sácala gratis en aistudio.google.com/apikey."),
  SERVICE_TOKEN: z
    .string()
    .min(
      32,
      "Es el secreto entre Next y Convex. Genera uno y ponlo en los DOS lados (ver SETUP.md).",
    ),
});

export type ServerEnv = z.infer<typeof Server>;

let cached: ServerEnv | null = null;

/**
 * Devuelve el entorno validado. Lanza con la lista completa de lo que falta,
 * no con la primera que encontró: arreglar de una en una es un viaje por cada
 * variable.
 */
export function serverEnv(): ServerEnv {
  if (cached !== null) return cached;

  const parsed = Server.safeParse(process.env);
  if (!parsed.success) {
    const missing = parsed.error.issues
      .map((issue) => `  · ${issue.path.join(".")}: ${issue.message}`)
      .join("\n");
    throw new EnvError(`Falta configuración en .env.local:\n${missing}`);
  }

  cached = parsed.data;
  return cached;
}

export class EnvError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "EnvError";
  }
}

/** Lo que se puede consultar sin exigir que esté: los módulos opcionales. */
export const optionalEnv = {
  /** La URL pública de la app; en Vercel la pone la plataforma. */
  siteUrl: () =>
    process.env.NEXT_PUBLIC_SITE_URL ??
    (process.env.VERCEL_URL ? `https://${process.env.VERCEL_URL}` : ""),
};

/**
 * Sólo para revisar el entorno sin lanzar: lo usa la pantalla de Ajustes para
 * decir qué está prendido y qué no, en vez de fallar en silencio.
 */
export function envReport(): { name: string; ok: boolean; hint: string }[] {
  return [
    {
      name: "Convex",
      ok: Boolean(process.env.NEXT_PUBLIC_CONVEX_URL),
      hint: "bunx convex dev",
    },
    {
      name: "Clerk",
      ok: Boolean(process.env.CLERK_SECRET_KEY),
      hint: "npx clerk@latest init",
    },
    {
      name: "Gemini",
      ok: (process.env.GEMINI_API_KEY ?? "").length >= 20,
      hint: "aistudio.google.com/apikey",
    },
    {
      name: "Token de servicio",
      ok: (process.env.SERVICE_TOKEN ?? "").length >= 32,
      hint: "el mismo valor en .env.local y en el entorno de Convex",
    },
  ];
}
