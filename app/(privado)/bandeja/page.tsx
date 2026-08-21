"use client";

import { useState } from "react";
import { useConvexAuth, useQuery, useMutation, useAction } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import {
  Badge,
  Button,
  EmptyState,
  ErrorNote,
  PageHeader,
  Skeleton,
  inputClass,
  relativeTime,
} from "@/components/ui";
import { mensajeDeError, explicarErrorDelModelo } from "@/lib/errores";

/**
 * La bandeja.
 *
 * No hay `useEffect` ni `setInterval` en toda la pantalla: la consulta de Convex
 * está suscrita, así que cuando entra un mensaje por el webhook —o cuando lo
 * clasifica el trabajo programado— esto se vuelve a pintar solo, en todas las
 * pestañas abiertas.
 */
const CATEGORIA: Record<string, { texto: string; tono: "danger" | "ok" | "neutral" | "accent" | "warn" }> = {
  complaint: { texto: "Queja", tono: "danger" },
  rule_question: { texto: "Duda de reglamento", tono: "accent" },
  dues_question: { texto: "Duda de cuota", tono: "warn" },
  visit_request: { texto: "Solicitud de visita", tono: "ok" },
  spam: { texto: "Spam", tono: "neutral" },
  other: { texto: "Otro", tono: "neutral" },
};

const FILTROS = [
  { id: undefined, label: "Todos" },
  { id: "new" as const, label: "Sin atender" },
  { id: "classified" as const, label: "Clasificados" },
  { id: "answered" as const, label: "Contestados" },
];

type Estado = "new" | "classified" | "answered" | "archived" | undefined;

export default function BandejaPage() {
  const { isAuthenticated } = useConvexAuth();
  const [filtro, setFiltro] = useState<Estado>(undefined);
  const [trabajando, setTrabajando] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [contestando, setContestando] = useState<string | null>(null);
  const [borrador, setBorrador] = useState("");

  const messages = useQuery(
    api.messages.list,
    isAuthenticated ? { status: filtro } : "skip",
  );
  const cargarEjemplo = useMutation(api.seed.load);
  const clasificar = useAction(api.classify.now);
  const contestar = useMutation(api.messages.answer);
  const archivar = useMutation(api.messages.archive);

  async function intentar(marca: string, accion: () => Promise<unknown>) {
    setTrabajando(marca);
    setError(null);
    try {
      await accion();
    } catch (problema) {
      setError(mensajeDeError(problema));
    } finally {
      setTrabajando(null);
    }
  }

  async function simular() {
    await intentar("simular", async () => {
      const response = await fetch("/api/simular", { method: "POST" });
      if (!response.ok) {
        const detalle = (await response.json()) as { error?: string };
        throw new Error(detalle.error ?? `Falló con HTTP ${response.status}`);
      }
    });
  }

  return (
    <div>
      <PageHeader
        title="Bandeja"
        actions={
          <>
            <Button onClick={() => void intentar("seed", () => cargarEjemplo({}))}>
              Datos de ejemplo
            </Button>
            <Button
              variant="primary"
              onClick={() => void simular()}
              disabled={trabajando === "simular"}
            >
              {trabajando === "simular" ? "Enviando…" : "Simular mensaje"}
            </Button>
          </>
        }
      >
        «Simular mensaje» firma un evento y lo manda al mismo webhook que usaría
        WhatsApp Business: firma HMAC con ventana de tiempo, idempotencia y
        clasificación programada. Lo que pruebas aquí es el camino real.
      </PageHeader>

      <div
        role="tablist"
        aria-label="Filtrar por estado"
        className="mb-5 flex flex-wrap gap-1.5"
      >
        {FILTROS.map((opcion) => (
          <button
            key={opcion.label}
            role="tab"
            aria-selected={filtro === opcion.id}
            onClick={() => setFiltro(opcion.id)}
            className={`rounded-lg px-3 py-1.5 text-sm transition ${
              filtro === opcion.id
                ? "bg-ink text-canvas"
                : "border border-line text-muted hover:text-ink"
            }`}
          >
            {opcion.label}
          </button>
        ))}
      </div>

      {error && <ErrorNote>{error}</ErrorNote>}

      {messages === undefined && <Skeleton lines={3} />}

      {messages?.length === 0 && (
        <EmptyState title="Aquí no hay nada todavía">
          Carga los datos de ejemplo y manda un mensaje simulado para verlo
          entrar solo.
        </EmptyState>
      )}

      <ul className="space-y-3">
        {messages?.map((message) => {
          const categoria = message.category ? CATEGORIA[message.category] : null;
          const abierto = contestando === message._id;

          return (
            <li
              key={message._id}
              className="rounded-xl border border-line bg-surface p-4"
            >
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                <span className="font-mono">{message.sender}</span>
                <span aria-hidden>·</span>
                <span>{message.channel}</span>
                <span aria-hidden>·</span>
                <time>{relativeTime(message.receivedAt)}</time>
                {categoria && <Badge tone={categoria.tono}>{categoria.texto}</Badge>}
                {/* Que se vea quién decidió: el modelo o la lista de palabras.
                    Sin esta distinción, una categoría puesta por reglas se lee
                    con la misma confianza que una entendida por un modelo. */}
                {message.classifiedBy === "rules" && <Badge tone="warn">por reglas</Badge>}
                {message.status === "answered" && <Badge tone="ok">contestado</Badge>}
                {message.status === "archived" && <Badge>archivado</Badge>}
              </div>

              <p className="mt-2 text-sm">{message.body}</p>

              {message.reason && (
                <p className="mt-3 text-xs text-muted">
                  <span className="font-medium">Por qué: </span>
                  {message.reason}
                </p>
              )}

              {message.classifyError &&
                (message.classifiedBy === "rules" ? (
                  <p className="mt-2 text-xs text-muted">
                    <span className="font-medium">Lo clasificaron las reglas</span>{" "}
                    porque el modelo no contestó:{" "}
                    {explicarErrorDelModelo(message.classifyError)}
                  </p>
                ) : (
                  <p className="mt-2 text-xs text-danger">
                    No se pudo clasificar:{" "}
                    {explicarErrorDelModelo(message.classifyError)}
                  </p>
                ))}

              {message.suggestedReply && message.status !== "answered" && (
                <p className="mt-2 rounded-lg bg-surface-2 px-3 py-2 text-sm">
                  <span className="text-xs text-muted">Sugerencia: </span>
                  {message.suggestedReply}
                </p>
              )}

              {message.reply && (
                <p className="mt-2 border-l-2 border-ok pl-3 text-sm">
                  <span className="text-xs text-muted">
                    Se contestó
                    {message.answeredBy ? ` (${message.answeredBy.label})` : ""}:{" "}
                  </span>
                  {message.reply}
                </p>
              )}

              {abierto && (
                <div className="mt-3 space-y-2">
                  <textarea
                    autoFocus
                    rows={3}
                    value={borrador}
                    onChange={(evento) => setBorrador(evento.target.value)}
                    className={inputClass}
                    aria-label="Respuesta"
                  />
                  <div className="flex gap-2">
                    <Button
                      variant="primary"
                      disabled={
                        borrador.trim().length === 0 || trabajando === message._id
                      }
                      onClick={() =>
                        void intentar(message._id, async () => {
                          await contestar({
                            messageId: message._id as Id<"messages">,
                            reply: borrador,
                          });
                          setContestando(null);
                          setBorrador("");
                        })
                      }
                    >
                      Enviar respuesta
                    </Button>
                    <Button onClick={() => setContestando(null)}>Cancelar</Button>
                  </div>
                </div>
              )}

              {!abierto && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {message.status !== "answered" && (
                    <Button
                      disabled={trabajando === message._id}
                      onClick={() =>
                        void intentar(message._id, () =>
                          clasificar({ messageId: message._id as Id<"messages"> }),
                        )
                      }
                    >
                      {trabajando === message._id
                        ? "Clasificando…"
                        : message.category
                          ? "Volver a clasificar"
                          : "Clasificar"}
                    </Button>
                  )}
                  {message.status !== "answered" && (
                    <Button
                      variant="primary"
                      onClick={() => {
                        setContestando(message._id);
                        setBorrador(message.suggestedReply ?? "");
                      }}
                    >
                      Contestar
                    </Button>
                  )}
                  {message.status !== "archived" && (
                    <Button
                      variant="danger"
                      onClick={() =>
                        void intentar(message._id, () =>
                          archivar({ messageId: message._id as Id<"messages"> }),
                        )
                      }
                    >
                      Archivar
                    </Button>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}
