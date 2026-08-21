import { v, type PropertyValidators, type ObjectType } from "convex/values";
import type {
  RegisteredQuery,
  RegisteredMutation,
  RegisteredAction,
} from "convex/server";
import {
  query,
  mutation,
  action,
  type QueryCtx,
  type MutationCtx,
  type ActionCtx,
} from "../_generated/server";
import { personalWorkspace } from "./ids";

/**
 * Quién está operando, y sobre qué fraccionamiento.
 *
 * Ninguna función de Convex de este proyecto corre sin uno de estos. Hay dos
 * maneras de conseguirlo y no hay una tercera:
 *
 *   · **Sesión** — un JWT de Clerk que Convex verifica contra el emisor
 *     configurado en `auth.config.ts`. Es lo que usa el navegador.
 *   · **Servicio** — el token que comparten Next y Convex. Lo usa el servidor de
 *     Next *después* de haber autenticado por su cuenta a quien llama: una llave
 *     de API en `/api/mcp`, o una firma HMAC en el webhook.
 *
 * La diferencia con casi cualquier ejemplo de Convex + Clerk que anda en línea:
 * ahí la identidad se revisa en el frontend o en el middleware, y las funciones
 * quedan abiertas a cualquiera que sepa la URL del deployment. Aquí la frontera
 * está dentro de la función, que es el único lugar donde no se puede rodear.
 */
export type ActorKind = "user" | "agent" | "api_key" | "system";

export type Actor = { kind: ActorKind; id: string; label: string };

export type Principal = {
  orgId: string;
  actor: Actor;
  /** "all" para una persona con sesión; la lista declarada para una llave. */
  scopes: readonly string[] | "all";
};

/** Los permisos que puede llevar una llave de API. */
export const SCOPES = [
  "messages:read",
  "messages:write",
  "residents:read",
  "residents:write",
  "houses:read",
  "houses:write",
  "visits:read",
  "visits:write",
  "incidents:read",
  "incidents:write",
] as const;

export type Scope = (typeof SCOPES)[number];

export const serviceValidator = v.object({
  token: v.string(),
  orgId: v.string(),
  actor: v.object({
    kind: v.union(
      v.literal("user"),
      v.literal("agent"),
      v.literal("api_key"),
      v.literal("system"),
    ),
    id: v.string(),
    label: v.string(),
  }),
  scopes: v.optional(v.array(v.string())),
});

export type ServiceCredentials = {
  token: string;
  orgId: string;
  actor: Actor;
  scopes?: string[];
};

/** Se lanza cuando falta identidad o permiso. El mensaje llega tal cual a quien llamó. */
export class AccessError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "AccessError";
  }
}

async function fromSession(ctx: { auth: QueryCtx["auth"] }): Promise<Principal> {
  const identity = await ctx.auth.getUserIdentity();
  if (identity === null) {
    throw new AccessError("No hay sesión. Entra antes de hacer esto.");
  }

  // Clerk manda org_id cuando la persona está trabajando dentro de una
  // organización. Si no hay ninguna, su espacio personal. Ojo con SETUP.md: el
  // claim tiene que estar en la plantilla JWT llamada convex, o cada quien
  // termina en un espacio personal distinto y parece que se perdieron los datos.
  const orgId =
    typeof identity.org_id === "string" && identity.org_id.length > 0
      ? identity.org_id
      : personalWorkspace(identity.subject);

  const label =
    (typeof identity.name === "string" && identity.name) ||
    (typeof identity.email === "string" && identity.email) ||
    identity.subject;

  return {
    orgId,
    actor: { kind: "user", id: identity.subject, label },
    scopes: "all",
  };
}

/**
 * Comprueba que quien llama es el servidor de Next.
 *
 * Se usa suelto en el único caso donde todavía no se sabe de qué fraccionamiento
 * se trata: autenticar una llave de API es, precisamente, averiguarlo.
 */
export function assertServiceToken(token: string): void {
  const expected = process.env.SERVICE_TOKEN;
  if (!expected || expected.length < 24) {
    throw new AccessError(
      "Falta SERVICE_TOKEN en el entorno de Convex. Corre: bunx convex env set SERVICE_TOKEN <valor>",
    );
  }
  if (!timingSafeEqual(token, expected)) {
    throw new AccessError("Token de servicio inválido.");
  }
}

function fromService(credentials: ServiceCredentials): Principal {
  assertServiceToken(credentials.token);
  if (credentials.orgId.length === 0) {
    throw new AccessError(
      "El token de servicio no dijo sobre qué fraccionamiento opera.",
    );
  }

  return {
    orgId: credentials.orgId,
    actor: credentials.actor,
    scopes: credentials.scopes ?? "all",
  };
}

/**
 * Comparación que tarda lo mismo con un token equivocado en el primer carácter
 * que en el último. Un === normal se rinde en el primer byte distinto y, medido
 * mil veces, va revelando el token carácter por carácter.
 *
 * Va a mano porque node:crypto no existe en el runtime de Convex.
 */
export function timingSafeEqual(a: string, b: string): boolean {
  if (a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function requireScope(principal: Principal, scope: Scope): void {
  if (principal.scopes === "all") return;
  if (principal.scopes.includes(scope)) return;
  throw new AccessError(
    `Esta credencial no trae el permiso "${scope}". Agrégalo a la llave en Ajustes o usa otra.`,
  );
}

type WithPrincipal<Ctx> = Ctx & { principal: Principal };

type Spec<Ctx, Args extends PropertyValidators, Output> = {
  args: Args;
  scope?: Scope;
  handler: (
    ctx: WithPrincipal<Ctx>,
    args: ObjectType<Args>,
  ) => Promise<Output>;
};

/*
 * Nota sobre los `as never` de aquí abajo.
 *
 * Convex deriva el tipo del handler a partir del validador de argumentos, y no
 * hay manera de convencer a TypeScript, en genérico, de que `ObjectType<Args>`
 * es exactamente ese tipo. El `as never` de adentro se compensa con el tipo de
 * retorno declarado afuera: lo que ve el resto del proyecto —y lo que se genera
 * en `_generated/api.d.ts`— sigue siendo exacto.
 */

/**
 * Una consulta que exige sesión de Clerk.
 *
 * `principal.orgId` llega resuelto; filtrar por él es cosa del handler, y por
 * eso todos los índices empiezan por orgId: si se te olvida, el índice ni
 * siquiera compila.
 */
export function sessionQuery<Args extends PropertyValidators, Output>(
  spec: Spec<QueryCtx, Args, Output>,
): RegisteredQuery<"public", ObjectType<Args>, Promise<Output>> {
  return query({
    args: spec.args,
    handler: (async (ctx: QueryCtx, args: ObjectType<Args>) => {
      const principal = await fromSession(ctx);
      if (spec.scope) requireScope(principal, spec.scope);
      return spec.handler({ ...ctx, principal }, args);
    }) as never,
  }) as unknown as RegisteredQuery<"public", ObjectType<Args>, Promise<Output>>;
}

export function sessionMutation<Args extends PropertyValidators, Output>(
  spec: Spec<MutationCtx, Args, Output>,
): RegisteredMutation<"public", ObjectType<Args>, Promise<Output>> {
  return mutation({
    args: spec.args,
    handler: (async (ctx: MutationCtx, args: ObjectType<Args>) => {
      const principal = await fromSession(ctx);
      if (spec.scope) requireScope(principal, spec.scope);
      return spec.handler({ ...ctx, principal }, args);
    }) as never,
  }) as unknown as RegisteredMutation<
    "public",
    ObjectType<Args>,
    Promise<Output>
  >;
}

export function sessionAction<Args extends PropertyValidators, Output>(
  spec: Spec<ActionCtx, Args, Output>,
): RegisteredAction<"public", ObjectType<Args>, Promise<Output>> {
  return action({
    args: spec.args,
    handler: (async (ctx: ActionCtx, args: ObjectType<Args>) => {
      const principal = await fromSession(ctx);
      if (spec.scope) requireScope(principal, spec.scope);
      return spec.handler({ ...ctx, principal }, args);
    }) as never,
  }) as unknown as RegisteredAction<"public", ObjectType<Args>, Promise<Output>>;
}

/**
 * Una consulta que llama el servidor de Next en nombre de alguien a quien ya
 * autenticó él (una llave de API, una firma de webhook).
 *
 * Las credenciales viajan en los argumentos y no en un encabezado porque Convex
 * no expone encabezados en queries ni mutations. Es un secreto entre dos
 * servidores: nunca sale al navegador.
 */
export function serviceQuery<Args extends PropertyValidators, Output>(
  spec: Spec<QueryCtx, Args, Output>,
): RegisteredQuery<
  "public",
  ObjectType<Args> & { service: ServiceCredentials },
  Promise<Output>
> {
  return query({
    args: { ...spec.args, service: serviceValidator },
    handler: (async (
      ctx: QueryCtx,
      args: ObjectType<Args> & { service: ServiceCredentials },
    ) => {
      const { service, ...rest } = args;
      const principal = fromService(service);
      if (spec.scope) requireScope(principal, spec.scope);
      return spec.handler({ ...ctx, principal }, rest as unknown as ObjectType<Args>);
    }) as never,
  }) as unknown as RegisteredQuery<
    "public",
    ObjectType<Args> & { service: ServiceCredentials },
    Promise<Output>
  >;
}

export function serviceMutation<Args extends PropertyValidators, Output>(
  spec: Spec<MutationCtx, Args, Output>,
): RegisteredMutation<
  "public",
  ObjectType<Args> & { service: ServiceCredentials },
  Promise<Output>
> {
  return mutation({
    args: { ...spec.args, service: serviceValidator },
    handler: (async (
      ctx: MutationCtx,
      args: ObjectType<Args> & { service: ServiceCredentials },
    ) => {
      const { service, ...rest } = args;
      const principal = fromService(service);
      if (spec.scope) requireScope(principal, spec.scope);
      return spec.handler({ ...ctx, principal }, rest as unknown as ObjectType<Args>);
    }) as never,
  }) as unknown as RegisteredMutation<
    "public",
    ObjectType<Args> & { service: ServiceCredentials },
    Promise<Output>
  >;
}
