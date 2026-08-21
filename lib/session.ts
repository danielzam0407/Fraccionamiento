import { auth, currentUser } from "@clerk/nextjs/server";
import { ConvexHttpClient } from "convex/browser";
import { serverEnv } from "@/lib/env";
import { personalWorkspace } from "@/convex/lib/ids";
import type { ServiceCredentials, Actor } from "@/convex/lib/principal";

/**
 * Los dos clientes de Convex que usa el servidor de Next, y de dónde saca cada
 * uno su autoridad.
 *
 *   · `convexForUser()` — lleva el JWT de Clerk de quien está usando la app.
 *     Sirve para las funciones con guarda de sesión.
 *   · `convexAsService()` — no lleva sesión: lleva el token de servicio y dice
 *     explícitamente en nombre de quién opera. Sirve para el agente y para MCP,
 *     que actúan cuando no hay navegador de por medio.
 *
 * Que sean dos objetos distintos no es ceremonia: es que en la bitácora se vea
 * la diferencia entre «lo hizo la administradora» y «lo hizo el agente por
 * encargo de la administradora», que es justo lo que un fraccionamiento quiere
 * poder distinguir.
 */
export type SessionContext = {
  userId: string;
  orgId: string;
  label: string;
};

/**
 * Quién está pidiendo esto y sobre qué fraccionamiento.
 *
 * El `orgId` se calcula igual aquí y dentro de Convex —organización activa de
 * Clerk, o espacio personal— porque si los dos lados no coinciden, la app
 * escribe en un espacio y lee de otro. Por eso la fórmula vive en un archivo
 * compartido (`convex/lib/ids.ts`) y no copiada en dos.
 */
export async function requireSession(): Promise<SessionContext> {
  const { userId, orgId } = await auth();
  if (!userId) throw new UnauthorizedError();

  const user = await currentUser();
  const label =
    user?.fullName ??
    user?.primaryEmailAddress?.emailAddress ??
    userId;

  return {
    userId,
    orgId: orgId ?? personalWorkspace(userId),
    label,
  };
}

export class UnauthorizedError extends Error {
  constructor() {
    super("No has iniciado sesión.");
    this.name = "UnauthorizedError";
  }
}

/** Cliente con el token de la persona: para las funciones con guarda de sesión. */
export async function convexForUser(): Promise<ConvexHttpClient> {
  const client = new ConvexHttpClient(serverEnv().NEXT_PUBLIC_CONVEX_URL);
  const { getToken } = await auth();
  const token = await getToken({ template: "convex" });
  if (token) client.setAuth(token);
  return client;
}

/** Cliente sin sesión: para las funciones con guarda de servicio. */
export function convexAsService(): ConvexHttpClient {
  return new ConvexHttpClient(serverEnv().NEXT_PUBLIC_CONVEX_URL);
}

/**
 * Las credenciales que acompañan a cada llamada de servicio: el token, sobre qué
 * fraccionamiento se opera, en nombre de quién, y con qué permisos.
 */
export function serviceCredentials(input: {
  orgId: string;
  actor: Actor;
  scopes?: string[];
}): ServiceCredentials {
  return {
    token: serverEnv().SERVICE_TOKEN,
    orgId: input.orgId,
    actor: input.actor,
    scopes: input.scopes,
  };
}

/** El actor «agente», que opera por encargo de una persona con nombre. */
export function agentActor(session: SessionContext): Actor {
  return {
    kind: "agent",
    id: session.userId,
    label: `agente · ${session.label}`,
  };
}
