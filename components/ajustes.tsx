"use client";

import { useState } from "react";
import { useConvexAuth, useQuery, useMutation, useAction } from "convex/react";
import type { FunctionReturnType } from "convex/server";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { SCOPES } from "@/convex/lib/principal";
import { SELECTABLE_MODELS } from "@/convex/lib/models";
import {
  Badge,
  Button,
  Card,
  ErrorNote,
  Field,
  Skeleton,
  inputClass,
  money,
  number,
  relativeTime,
} from "@/components/ui";
import { BudgetBar } from "@/components/budget-bar";
import { mensajeDeError } from "@/lib/errores";

/**
 * La pantalla que convierte esto en un producto y no en una demo.
 *
 * Es donde el fraccionamiento hace las cuatro cosas que va a querer hacer
 * solo: ponerle tope al gasto, generar y revocar llaves, ver por dónde le
 * entran los mensajes, y revisar qué hizo el agente. Si cualquiera de esas
 * cuatro requiere abrirle un ticket a soporte, no se puede vender.
 */
export function Ajustes() {
  const { isAuthenticated } = useConvexAuth();
  const skip = isAuthenticated ? {} : "skip";

  const workspace = useQuery(api.workspaces.get, skip);
  const [error, setError] = useState<string | null>(null);

  if (workspace === undefined) return <Skeleton lines={4} />;
  if (workspace === null) {
    return (
      <Card>
        <p className="text-sm text-muted">Preparando tu fraccionamiento…</p>
      </Card>
    );
  }

  return (
    <div className="space-y-8">
      {error && <ErrorNote>{error}</ErrorNote>}
      <Espacio workspace={workspace} onError={setError} />
      <Llaves onError={setError} />
      <Webhook onError={setError} />
      <Gasto />
      <Bitacora />
    </div>
  );
}

type Workspace = NonNullable<FunctionReturnType<typeof api.workspaces.get>>;

function Espacio({
  workspace,
  onError,
}: {
  workspace: Workspace;
  onError: (mensaje: string) => void;
}) {
  const actualizar = useMutation(api.workspaces.update);
  const [nombre, setNombre] = useState(workspace.displayName);
  const [tope, setTope] = useState(String(workspace.monthlyBudgetUsd));
  const [guardado, setGuardado] = useState(false);

  async function guardar(cambios: Parameters<typeof actualizar>[0]) {
    onError("");
    setGuardado(false);
    try {
      await actualizar(cambios);
      setGuardado(true);
    } catch (problema) {
      onError(mensajeDeError(problema));
    }
  }

  return (
    <Card className="space-y-5">
      <div>
        <h2 className="text-sm font-semibold">Fraccionamiento</h2>
        <p className="mt-1 text-sm text-muted">
          {workspace.personal
            ? "Este es tu espacio personal. Crea una organización desde el selector de arriba para trabajarlo con el resto de la administración: los datos de cada fraccionamiento viven aparte."
            : "Los datos de este fraccionamiento no se cruzan con los de ningún otro."}
        </p>
      </div>

      <BudgetBar budget={workspace.budget} />

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nombre">
          <input
            value={nombre}
            onChange={(evento) => setNombre(evento.target.value)}
            onBlur={() => void guardar({ displayName: nombre })}
            className={inputClass}
          />
        </Field>

        <Field
          label="Tope de gasto mensual (USD)"
          hint="Al llegar aquí, el agente y el clasificador se detienen. Con 0, nunca arrancan."
        >
          <input
            type="number"
            min={0}
            step={1}
            value={tope}
            onChange={(evento) => setTope(evento.target.value)}
            onBlur={() => void guardar({ monthlyBudgetUsd: Number(tope) })}
            className={inputClass}
          />
        </Field>

        <Field label="Modelo del asistente" hint="El que conversa y usa herramientas.">
          <select
            value={workspace.agentModel}
            onChange={(evento) => void guardar({ agentModel: evento.target.value })}
            className={inputClass}
          >
            {SELECTABLE_MODELS.map((modelo) => (
              <option key={modelo.id} value={modelo.id}>
                {modelo.label}
              </option>
            ))}
          </select>
        </Field>

        <Field
          label="Modelo del clasificador"
          hint="Corre en cada mensaje que entra: aquí el barato es el correcto."
        >
          <select
            value={workspace.classifierModel}
            onChange={(evento) =>
              void guardar({ classifierModel: evento.target.value })
            }
            className={inputClass}
          >
            {SELECTABLE_MODELS.map((modelo) => (
              <option key={modelo.id} value={modelo.id}>
                {modelo.label}
              </option>
            ))}
          </select>
        </Field>
      </div>

      <label className="flex items-center gap-2 text-sm">
        <input
          type="checkbox"
          checked={workspace.autoClassify}
          onChange={(evento) =>
            void guardar({ autoClassify: evento.target.checked })
          }
        />
        Clasificar solo lo que entra por el webhook
      </label>

      {guardado && <p className="text-xs text-ok">Guardado.</p>}
    </Card>
  );
}

function Llaves({ onError }: { onError: (mensaje: string) => void }) {
  const { isAuthenticated } = useConvexAuth();
  const llaves = useQuery(api.apiKeys.list, isAuthenticated ? {} : "skip");
  const generar = useAction(api.apiKeys.issue);
  const revocar = useMutation(api.apiKeys.revoke);

  const [nombre, setNombre] = useState("");
  const [permisos, setPermisos] = useState<string[]>([
    "messages:read",
    "residents:read",
    "visits:read",
    "visits:write",
    "incidents:read",
    "incidents:write",
  ]);
  const [reciente, setReciente] = useState<string | null>(null);
  const [generando, setGenerando] = useState(false);

  async function crear(evento: React.FormEvent) {
    evento.preventDefault();
    setGenerando(true);
    onError("");
    try {
      const { key } = await generar({ name: nombre, scopes: permisos });
      setReciente(key);
      setNombre("");
    } catch (problema) {
      onError(mensajeDeError(problema));
    } finally {
      setGenerando(false);
    }
  }

  return (
    <Card className="space-y-5">
      <div>
        <h2 className="text-sm font-semibold">Llaves de API</h2>
        <p className="mt-1 text-sm text-muted">
          Es lo que pega un agente de fuera —Claude Code, la caseta
          automatizada del fraccionamiento— para operar este espacio por MCP.
          De la llave solo guardamos su hash: si la pierdes no se recupera, se
          genera otra.
        </p>
      </div>

      {reciente && (
        <div className="rounded-lg border border-ok/40 bg-ok/8 p-4">
          <p className="text-sm font-medium">
            Cópiala ahora: no se vuelve a mostrar.
          </p>
          <code className="mt-2 block break-all rounded-lg bg-surface-2 px-3 py-2 font-mono text-xs">
            {reciente}
          </code>
          <div className="mt-2 flex gap-2">
            <Button
              onClick={() => void navigator.clipboard.writeText(reciente)}
              className="text-xs"
            >
              Copiar
            </Button>
            <Button onClick={() => setReciente(null)} className="text-xs">
              Ya la guardé
            </Button>
          </div>
        </div>
      )}

      <form onSubmit={crear} className="space-y-3">
        <div className="flex flex-wrap gap-2">
          <input
            value={nombre}
            onChange={(evento) => setNombre(evento.target.value)}
            placeholder="Para qué es: «Caseta principal»"
            aria-label="Nombre de la llave"
            className={`${inputClass} sm:flex-1`}
          />
          <Button
            type="submit"
            variant="primary"
            disabled={generando || nombre.trim().length === 0}
          >
            {generando ? "Generando…" : "Generar llave"}
          </Button>
        </div>

        <fieldset className="flex flex-wrap gap-x-4 gap-y-2">
          <legend className="mb-1 text-xs text-muted">
            Permisos: dale solo los que necesite. Una llave de lectura no puede
            autorizar una visita.
          </legend>
          {SCOPES.map((permiso) => (
            <label key={permiso} className="flex items-center gap-1.5 text-xs">
              <input
                type="checkbox"
                checked={permisos.includes(permiso)}
                onChange={(evento) =>
                  setPermisos((antes) =>
                    evento.target.checked
                      ? [...antes, permiso]
                      : antes.filter((item) => item !== permiso),
                  )
                }
              />
              <span className="font-mono">{permiso}</span>
            </label>
          ))}
        </fieldset>
      </form>

      {llaves && llaves.length > 0 && (
        <ul className="divide-y divide-line">
          {llaves.map((llave) => (
            <li
              key={llave._id}
              className="flex flex-wrap items-center justify-between gap-3 py-3"
            >
              <div className="min-w-0">
                <p className="text-sm">
                  {llave.name}{" "}
                  <span className="font-mono text-xs text-muted">
                    {llave.prefix}…
                  </span>
                </p>
                <p className="mt-0.5 text-xs text-muted">
                  {llave.scopes.join(" · ")}
                </p>
                <p className="mt-0.5 text-xs text-muted">
                  {llave.revokedAt
                    ? `revocada ${relativeTime(llave.revokedAt)}`
                    : llave.lastUsedAt
                      ? `último uso ${relativeTime(llave.lastUsedAt)}`
                      : "nunca se ha usado"}
                </p>
              </div>
              {llave.revokedAt ? (
                <Badge tone="danger">revocada</Badge>
              ) : (
                <Button
                  variant="danger"
                  className="text-xs"
                  onClick={() =>
                    void revocar({ keyId: llave._id as Id<"apiKeys"> }).catch(
                      (problema) => onError(mensajeDeError(problema)),
                    )
                  }
                >
                  Revocar
                </Button>
              )}
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}

function Webhook({ onError }: { onError: (mensaje: string) => void }) {
  const pedirSecreto = useAction(api.workspaces.signingSecret);
  const rotar = useAction(api.workspaces.rotateWebhook);
  const [datos, setDatos] = useState<{ url: string; secret: string } | null>(null);

  async function mostrar() {
    onError("");
    try {
      setDatos(await pedirSecreto({}));
    } catch (problema) {
      onError(mensajeDeError(problema));
    }
  }

  return (
    <Card className="space-y-4">
      <div>
        <h2 className="text-sm font-semibold">Por dónde entran los mensajes</h2>
        <p className="mt-1 text-sm text-muted">
          Esta es la URL que se le da al proveedor (WhatsApp Business, tu
          formulario web). Firma cada envío con HMAC-SHA256 sobre{" "}
          <code className="font-mono text-xs">timestamp.cuerpo</code> y mándala en{" "}
          <code className="font-mono text-xs">x-signature</code>, con el mismo
          timestamp en <code className="font-mono text-xs">x-timestamp</code>. Se
          rechaza lo que traiga más de cinco minutos.
        </p>
      </div>

      {datos === null ? (
        <Button onClick={() => void mostrar()}>Ver URL y secreto</Button>
      ) : (
        <div className="space-y-2">
          <code className="block break-all rounded-lg bg-surface-2 px-3 py-2 font-mono text-xs">
            {datos.url}
          </code>
          <code className="block break-all rounded-lg bg-surface-2 px-3 py-2 font-mono text-xs">
            {datos.secret}
          </code>
          <div className="flex gap-2">
            <Button
              className="text-xs"
              onClick={() => void navigator.clipboard.writeText(datos.secret)}
            >
              Copiar secreto
            </Button>
            <Button
              variant="danger"
              className="text-xs"
              onClick={() =>
                void rotar({})
                  .then(() => setDatos(null))
                  .catch((problema) => onError(mensajeDeError(problema)))
              }
            >
              Rotar (la URL anterior deja de servir)
            </Button>
          </div>
          <p className="text-xs text-muted">
            El secreto no está guardado en ningún lado: se deriva de la llave
            maestra y de esta ruta. Por eso rotarlo es cambiar la ruta.
          </p>
        </div>
      )}
    </Card>
  );
}

function Gasto() {
  const { isAuthenticated } = useConvexAuth();
  const dias = useQuery(api.usage.recent, isAuthenticated ? {} : "skip");
  if (dias === undefined || dias.length === 0) return null;

  const maximo = Math.max(...dias.map((dia) => dia.costUsd), 0.000001);

  return (
    <Card>
      <h2 className="text-sm font-semibold">Gasto por día</h2>
      <ul className="mt-4 space-y-1.5">
        {dias.map((dia) => (
          <li key={dia.day} className="flex items-center gap-3 text-xs">
            <span className="w-20 shrink-0 font-mono text-muted">{dia.day}</span>
            <span className="h-2 flex-1 overflow-hidden rounded-full bg-surface-2">
              <span
                className="block h-full rounded-full bg-accent"
                style={{ width: `${Math.max(2, (dia.costUsd / maximo) * 100)}%` }}
              />
            </span>
            <span className="w-24 shrink-0 text-right tabular-nums">
              {money.format(dia.costUsd)}
            </span>
            <span className="w-16 shrink-0 text-right text-muted tabular-nums">
              {number.format(dia.calls)}
            </span>
          </li>
        ))}
      </ul>
    </Card>
  );
}

function Bitacora() {
  const { isAuthenticated } = useConvexAuth();
  const entradas = useQuery(api.audit.recent, isAuthenticated ? {} : "skip");

  return (
    <Card>
      <h2 className="text-sm font-semibold">Bitácora</h2>
      <p className="mt-1 text-sm text-muted">
        Cada acción queda firmada con quién la hizo, en la misma transacción que
        el cambio. No hay forma de borrar una entrada, y es a propósito.
      </p>

      {entradas === undefined && <Skeleton lines={2} />}
      {entradas?.length === 0 && (
        <p className="mt-4 text-sm text-muted">Todavía no hay nada anotado.</p>
      )}

      {entradas && entradas.length > 0 && (
        <ul className="mt-4 divide-y divide-line text-sm">
          {entradas.slice(0, 30).map((entrada) => (
            <li key={entrada._id} className="flex flex-wrap gap-x-3 gap-y-1 py-2">
              <span className="font-mono text-xs text-muted">
                {entrada.action}
              </span>
              <Badge tone={entrada.actor.kind === "user" ? "neutral" : "accent"}>
                {entrada.actor.label}
              </Badge>
              {entrada.detail && (
                <span className="min-w-0 flex-1 truncate text-muted">
                  {entrada.detail}
                </span>
              )}
              <time className="text-xs text-muted">{relativeTime(entrada.at)}</time>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );
}
