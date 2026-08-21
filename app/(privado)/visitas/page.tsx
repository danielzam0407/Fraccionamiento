"use client";

import { useMemo, useState } from "react";
import { useConvexAuth, useQuery, useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import {
  Badge,
  Button,
  EmptyState,
  ErrorNote,
  Field,
  PageHeader,
  Skeleton,
  inputClass,
} from "@/components/ui";
import { mensajeDeError } from "@/lib/errores";

/**
 * La agenda de visitas.
 *
 * Es el calendario que pidió el negocio: esta pantalla lee `visits` en vivo
 * (se repinta sola cuando el agente agenda algo por el chat o por MCP) y cada
 * tarjeta trae un enlace de un clic para agregar la visita a Google Calendar
 * — sin OAuth, sin llaves, ver `convex/lib/calendar.ts`.
 */
const ESTADO: Record<string, { texto: string; tono: "ok" | "accent" | "neutral" | "danger" | "warn" }> = {
  authorized: { texto: "autorizada", tono: "ok" },
  checked_in: { texto: "adentro", tono: "accent" },
  checked_out: { texto: "salió", tono: "neutral" },
  cancelled: { texto: "cancelada", tono: "danger" },
  expired: { texto: "vencida", tono: "warn" },
  pending: { texto: "pendiente", tono: "warn" },
};

function inicioDeHoy(): number {
  const ahora = new Date();
  return new Date(ahora.getFullYear(), ahora.getMonth(), ahora.getDate()).getTime();
}

const DIA_MS = 24 * 60 * 60 * 1000;

function paraInputLocal(atMs: number): string {
  const conOffset = new Date(atMs - new Date().getTimezoneOffset() * 60_000);
  return conOffset.toISOString().slice(0, 16);
}

export default function VisitasPage() {
  const { isAuthenticated } = useConvexAuth();
  const [rango, setRango] = useState<"hoy" | "semana">("hoy");
  const [error, setError] = useState<string | null>(null);
  const [mostrarForma, setMostrarForma] = useState(false);

  const { from, to } = useMemo(() => {
    const inicio = inicioDeHoy();
    return { from: inicio, to: inicio + (rango === "hoy" ? DIA_MS : 7 * DIA_MS) };
  }, [rango]);

  const visitas = useQuery(
    api.visits.agenda,
    isAuthenticated ? { from, to } : "skip",
  );
  const checkIn = useMutation(api.visits.checkIn);
  const checkOut = useMutation(api.visits.checkOut);
  const cancelar = useMutation(api.visits.cancel);

  async function accion(fn: () => Promise<unknown>) {
    setError(null);
    try {
      await fn();
    } catch (problema) {
      setError(mensajeDeError(problema));
    }
  }

  return (
    <div>
      <PageHeader
        title="Visitas"
        actions={
          <Button variant="primary" onClick={() => setMostrarForma((v) => !v)}>
            {mostrarForma ? "Cerrar" : "Agendar visita"}
          </Button>
        }
      >
        Cada visita agendada trae su código de acceso y un enlace para
        agregarla a Google Calendar. El asistente puede agendar, cancelar y dar
        entrada con las mismas herramientas que esta pantalla.
      </PageHeader>

      {mostrarForma && (
        <FormaAgendar onError={setError} onListo={() => setMostrarForma(false)} />
      )}

      <div role="tablist" aria-label="Rango" className="mb-5 flex gap-1.5">
        {(["hoy", "semana"] as const).map((opcion) => (
          <button
            key={opcion}
            role="tab"
            aria-selected={rango === opcion}
            onClick={() => setRango(opcion)}
            className={`rounded-lg px-3 py-1.5 text-sm transition ${
              rango === opcion
                ? "bg-ink text-canvas"
                : "border border-line text-muted hover:text-ink"
            }`}
          >
            {opcion === "hoy" ? "Hoy" : "Próximos 7 días"}
          </button>
        ))}
      </div>

      {error && <ErrorNote>{error}</ErrorNote>}

      {visitas === undefined && <Skeleton lines={3} />}

      {visitas?.length === 0 && (
        <EmptyState title="No hay visitas agendadas en este rango">
          Agenda una a mano o pídeselo al asistente en /chat.
        </EmptyState>
      )}

      <ul className="space-y-3">
        {visitas?.map((visita) => {
          const estado = ESTADO[visita.status];
          return (
            <li key={visita._id} className="rounded-xl border border-line bg-surface p-4">
              <div className="flex flex-wrap items-center gap-2 text-xs text-muted">
                <time className="font-mono">
                  {new Date(visita.scheduledStart).toLocaleString("es-MX", {
                    weekday: "short",
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                  {" – "}
                  {new Date(visita.scheduledEnd).toLocaleTimeString("es-MX", {
                    hour: "2-digit",
                    minute: "2-digit",
                  })}
                </time>
                <span aria-hidden>·</span>
                <span>{visita.houseAddress}</span>
                <Badge tone={estado.tono}>{estado.texto}</Badge>
              </div>

              <p className="mt-2 text-sm font-medium">{visita.visitorName}</p>
              {visita.visitorPhone && (
                <p className="text-xs text-muted">{visita.visitorPhone}</p>
              )}
              {visita.notes && <p className="mt-1 text-sm text-muted">{visita.notes}</p>}

              <div className="mt-2 flex flex-wrap items-center gap-2 text-xs">
                <code className="rounded bg-surface-2 px-2 py-1 font-mono">{visita.code}</code>
                {visita.calendarLink && (
                  <a
                    href={visita.calendarLink}
                    target="_blank"
                    rel="noreferrer"
                    className="underline hover:text-ink"
                  >
                    Agregar a Google Calendar
                  </a>
                )}
              </div>

              {visita.status === "authorized" && (
                <div className="mt-3 flex gap-2">
                  <Button
                    variant="primary"
                    className="text-xs"
                    onClick={() => void accion(() => checkIn({ code: visita.code }))}
                  >
                    Dar entrada
                  </Button>
                  <Button
                    variant="danger"
                    className="text-xs"
                    onClick={() =>
                      void accion(() => cancelar({ visitId: visita._id as Id<"visits"> }))
                    }
                  >
                    Cancelar
                  </Button>
                </div>
              )}
              {visita.status === "checked_in" && (
                <div className="mt-3">
                  <Button
                    className="text-xs"
                    onClick={() => void accion(() => checkOut({ code: visita.code }))}
                  >
                    Dar salida
                  </Button>
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function FormaAgendar({
  onError,
  onListo,
}: {
  onError: (mensaje: string | null) => void;
  onListo: () => void;
}) {
  const [termino, setTermino] = useState("");
  const buscar = useQuery(api.houses.search, termino.trim() ? { term: termino } : "skip");
  const [houseId, setHouseId] = useState<Id<"houses"> | null>(null);
  const [houseLabel, setHouseLabel] = useState("");

  const [visitorName, setVisitorName] = useState("");
  const [visitorPhone, setVisitorPhone] = useState("");
  // Inicializador perezoso: `Date.now()` es impuro y no puede correr en el
  // cuerpo del render, solo dentro de la función que useState llama una vez.
  const [inicio, setInicio] = useState(() => paraInputLocal(Date.now() + 60 * 60 * 1000));
  const [fin, setFin] = useState(() => paraInputLocal(Date.now() + 2 * 60 * 60 * 1000));
  const [notas, setNotas] = useState("");
  const [enviando, setEnviando] = useState(false);

  const agendar = useMutation(api.visits.schedule);

  async function enviar(evento: React.FormEvent) {
    evento.preventDefault();
    if (houseId === null) {
      onError("Busca y elige la casa antes de agendar.");
      return;
    }
    const scheduledStart = new Date(inicio).getTime();
    const scheduledEnd = new Date(fin).getTime();

    setEnviando(true);
    onError(null);
    try {
      await agendar({
        houseId,
        visitorName,
        visitorPhone: visitorPhone || undefined,
        scheduledStart,
        scheduledEnd,
        notes: notas || undefined,
      });
      onListo();
    } catch (problema) {
      onError(mensajeDeError(problema));
    } finally {
      setEnviando(false);
    }
  }

  return (
    <form
      onSubmit={enviar}
      className="mb-6 space-y-4 rounded-xl border border-line bg-surface p-4"
    >
      <Field label="Casa" hint="Busca por domicilio o sección y elige una.">
        <input
          value={houseId ? houseLabel : termino}
          onChange={(evento) => {
            setHouseId(null);
            setTermino(evento.target.value);
          }}
          placeholder="Ej. 'Roble 12'"
          className={inputClass}
        />
        {houseId === null && buscar && buscar.length > 0 && (
          <ul className="mt-1 max-h-40 space-y-1 overflow-auto rounded-lg border border-line bg-surface p-1">
            {buscar.map((house) => (
              <li key={house._id}>
                <button
                  type="button"
                  onClick={() => {
                    setHouseId(house._id);
                    setHouseLabel(house.address);
                  }}
                  className="w-full rounded px-2 py-1 text-left text-sm hover:bg-surface-2"
                >
                  {house.address}
                  {house.section ? ` · ${house.section}` : ""}
                </button>
              </li>
            ))}
          </ul>
        )}
      </Field>

      <div className="grid gap-4 sm:grid-cols-2">
        <Field label="Nombre de quien llega">
          <input
            value={visitorName}
            onChange={(evento) => setVisitorName(evento.target.value)}
            required
            className={inputClass}
          />
        </Field>
        <Field label="Teléfono (opcional)">
          <input
            value={visitorPhone}
            onChange={(evento) => setVisitorPhone(evento.target.value)}
            className={inputClass}
          />
        </Field>
        <Field label="Entrada">
          <input
            type="datetime-local"
            value={inicio}
            onChange={(evento) => setInicio(evento.target.value)}
            required
            className={inputClass}
          />
        </Field>
        <Field label="Salida">
          <input
            type="datetime-local"
            value={fin}
            onChange={(evento) => setFin(evento.target.value)}
            required
            className={inputClass}
          />
        </Field>
      </div>

      <Field label="Notas para el guardia (opcional)">
        <input
          value={notas}
          onChange={(evento) => setNotas(evento.target.value)}
          className={inputClass}
        />
      </Field>

      <Button type="submit" variant="primary" disabled={enviando}>
        {enviando ? "Agendando…" : "Agendar visita"}
      </Button>
    </form>
  );
}
