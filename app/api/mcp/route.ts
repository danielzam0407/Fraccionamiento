import { createHash } from "node:crypto";
import { createMcpHandler, withMcpAuth } from "mcp-handler";
import { api } from "@/convex/_generated/api";
import { TOOLS, runTool } from "@/lib/tools";
import { convexAsService, serviceCredentials } from "@/lib/session";
import { serverEnv } from "@/lib/env";
import { log, requestId, stopwatch } from "@/lib/log";
import { BRAND } from "@/lib/brand";

/**
 * El servidor MCP, servido por HTTP desde la propia app.
 *
 * Por HTTP y no por stdio: un subproceso sirve en la laptop de quien programa y
 * en ningún otro lado. Esto se despliega con el resto de la app, lo consume
 * cualquier cliente MCP —Claude Code, la caseta automatizada de un
 * fraccionamiento— y no hay procesos que administrar.
 *
 * **La autenticación es una llave de API con permisos**, no un token compartido
 * para todo el mundo. De la llave solo se guarda el hash; trae el
 * fraccionamiento sobre el que opera y qué puede hacer, se revoca desde
 * Ajustes y deja fecha de último uso. Un token único en el `.env` no se puede
 * quitar sin apagarle el agente a todos.
 *
 * Se conecta así (Claude Code, `.mcp.json`):
 *   { "type": "http", "url": "http://localhost:3000/api/mcp",
 *     "headers": { "Authorization": "Bearer ${PORTON_API_KEY}" } }
 */
type McpAuth = {
  orgId: string;
  label: string;
  scopes: string[];
};

const handler = createMcpHandler(
  (server) => {
    for (const tool of TOOLS) {
      server.registerTool(
        tool.name,
        {
          title: tool.title,
          description: tool.description,
          inputSchema: tool.input,
          // El cliente MCP le enseña esto a la persona antes de aprobar la
          // llamada. Marcar bien qué lee y qué escribe es la diferencia entre
          // «aprobar todo» y «aprobar a ciegas».
          annotations: {
            title: tool.title,
            readOnlyHint: tool.readOnly,
            destructiveHint: false,
            idempotentHint: tool.readOnly,
            openWorldHint: false,
          },
        },
        async (args: unknown, ctx) => {
          const auth = ctx.http?.authInfo;
          const extra = auth?.extra as McpAuth | undefined;
          if (extra === undefined) {
            return {
              content: [{ type: "text" as const, text: "Sin credencial válida." }],
              isError: true,
            };
          }

          const result = await runTool(tool.name, args, {
            convex: convexAsService(),
            credentials: serviceCredentials({
              orgId: extra.orgId,
              actor: {
                kind: "api_key",
                id: auth?.clientId ?? "llave",
                label: extra.label,
              },
              scopes: extra.scopes,
            }),
          });

          return {
            content: [{ type: "text" as const, text: result.text }],
            ...(isPlainObject(result.data)
              ? { structuredContent: result.data }
              : {}),
          };
        },
      );
    }
  },
  {
    serverInfo: { name: BRAND.name.toLowerCase(), version: "1.0.0" },
    instructions:
      `Herramientas de operación de ${BRAND.name}: bandeja de residentes, ` +
      "agenda de visitas e incidentes. Busca a la casa o al residente antes de " +
      "contestarle, y abre un incidente en vez de inventar montos de cuota, " +
      "horarios o códigos de acceso.",
  },
);

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Verifica la llave: hash, búsqueda, permisos y tope de peticiones.
 *
 * Devolver `undefined` hace que `withMcpAuth` conteste 401 con el encabezado
 * `WWW-Authenticate` que pide el protocolo. Da igual el motivo —llave falsa,
 * revocada o vencida—: hacia afuera se ve idéntico, porque distinguirlos le
 * dice a quien toca puertas cuáles existen.
 */
const guarded = withMcpAuth(
  handler,
  async (request, bearer) => {
    const id = requestId(request);
    const elapsed = stopwatch();
    if (!bearer) return undefined;

    // Se manda el hash, no el secreto: la llave en claro no viaja dos veces por
    // la red ni aparece en los registros de Convex.
    const hash = createHash("sha256").update(bearer).digest("hex");

    const convex = convexAsService();
    const found = await convex.mutation(api.apiKeys.authenticate, {
      token: serverEnv().SERVICE_TOKEN,
      hash,
    });

    if (found === null || "error" in found) {
      log.warn("mcp: credencial rechazada", {
        requestId: id,
        route: "/api/mcp",
        durationMs: elapsed(),
        reason: found?.error ?? "desconocida",
      });
      return undefined;
    }

    // El tope también aplica a las máquinas. Un bucle en el agente de un
    // fraccionamiento gasta lo mismo que un bucle en el navegador.
    const quota = await convex.mutation(api.rateLimit.consumeForService, {
      bucket: "mcp",
      capacity: 120,
      refillPerMinute: 60,
      service: serviceCredentials({
        orgId: found.orgId,
        actor: { kind: "api_key", id: found.keyId, label: found.name },
      }),
    });
    if (!quota.allowed) {
      log.warn("mcp: tope de peticiones", {
        requestId: id,
        orgId: found.orgId,
        route: "/api/mcp",
      });
      return undefined;
    }

    log.info("mcp: credencial aceptada", {
      requestId: id,
      orgId: found.orgId,
      actor: found.prefix,
      route: "/api/mcp",
      durationMs: elapsed(),
    });

    return {
      token: bearer,
      clientId: found.keyId,
      scopes: found.scopes,
      extra: {
        orgId: found.orgId,
        label: found.name,
        scopes: found.scopes,
      } satisfies McpAuth,
    };
  },
  { required: true },
);

export { guarded as GET, guarded as POST, guarded as DELETE };
