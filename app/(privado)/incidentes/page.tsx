"use client";

import { useState } from "react";
import { useConvexAuth, useQuery, useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import {
  Badge,
  Button,
  ErrorNote,
  PageHeader,
  Skeleton,
  inputClass,
  relativeTime,
} from "@/components/ui";
import { mensajeDeError } from "@/lib/errores";

/**
 * Los incidentes.
 *
 * Es donde se ve la regla que vende este producto: **si un agente lo puede
 * operar, que lo opere**. Los incidentes que abre el agente caen aquí solos,
 * firmados con su nombre, junto a los que abre una persona. Déjala abierta en
 * otra pestaña mientras le pides uno al asistente.
 */
const COLUMNAS = [
  { estado: "pending" as const, titulo: "Pendientes" },
  { estado: "in_progress" as const, titulo: "En curso" },
  { estado: "done" as const, titulo: "Listos" },
];

const PRIORIDAD: Record<string, { texto: string; tono: "danger" | "warn" | "neutral" }> = {
  high: { texto: "alta", tono: "danger" },
  medium: { texto: "media", tono: "warn" },
  low: { texto: "baja", tono: "neutral" },
};

const CATEGORIA: Record<string, string> = {
  maintenance: "mantenimiento",
  security: "seguridad",
  complaint: "queja",
  other: "otro",
};

const SIGUIENTE: Record<string, "pending" | "in_progress" | "done"> = {
  pending: "in_progress",
  in_progress: "done",
  done: "pending",
};

export default function IncidentesPage() {
  const { isAuthenticated } = useConvexAuth();
  const incidents = useQuery(api.incidents.list, isAuthenticated ? {} : "skip");
  const crear = useMutation(api.incidents.create);
  const cambiarEstado = useMutation(api.incidents.setStatus);
  const borrar = useMutation(api.incidents.remove);

  const [titulo, setTitulo] = useState("");
  const [prioridad, setPrioridad] = useState<"low" | "medium" | "high">("medium");
  const [categoria, setCategoria] = useState<"maintenance" | "security" | "complaint" | "other">(
    "maintenance",
  );
  const [error, setError] = useState<string | null>(null);

  async function agregar(evento: React.FormEvent) {
    evento.preventDefault();
    const title = titulo.trim();
    if (title.length === 0) return;

    setTitulo("");
    setError(null);
    try {
      await crear({ title, priority: prioridad, category: categoria });
    } catch (problema) {
      setError(mensajeDeError(problema));
    }
  }

  return (
    <div>
      <PageHeader title="Incidentes">
        Los incidentes que abre el agente aparecen aquí solos, marcados como{" "}
        <span className="font-mono text-ink">agente</span>. Moverlos de estado
        también lo puede hacer él; borrarlos, no: eso es cosa de una persona.
      </PageHeader>

      <form onSubmit={agregar} className="mb-6 flex flex-wrap gap-2">
        <input
          value={titulo}
          onChange={(evento) => setTitulo(evento.target.value)}
          placeholder="Abrir un incidente a mano…"
          aria-label="Título del incidente"
          className={`${inputClass} sm:flex-1`}
        />
        <select
          value={categoria}
          onChange={(evento) =>
            setCategoria(evento.target.value as typeof categoria)
          }
          aria-label="Categoría"
          className={`${inputClass} sm:w-44`}
        >
          <option value="maintenance">Mantenimiento</option>
          <option value="security">Seguridad</option>
          <option value="complaint">Queja</option>
          <option value="other">Otro</option>
        </select>
        <select
          value={prioridad}
          onChange={(evento) =>
            setPrioridad(evento.target.value as "low" | "medium" | "high")
          }
          aria-label="Prioridad"
          className={`${inputClass} sm:w-40`}
        >
          <option value="low">Prioridad baja</option>
          <option value="medium">Prioridad media</option>
          <option value="high">Prioridad alta</option>
        </select>
        <Button type="submit" variant="primary" disabled={titulo.trim().length === 0}>
          Abrir
        </Button>
      </form>

      {error && <ErrorNote>{error}</ErrorNote>}

      {incidents === undefined ? (
        <Skeleton lines={3} />
      ) : (
        <div className="grid gap-4 md:grid-cols-3">
          {COLUMNAS.map((columna) => {
            const propios = incidents.filter(
              (incident) => incident.status === columna.estado,
            );

            return (
              <section
                key={columna.estado}
                aria-label={columna.titulo}
                className="rounded-xl border border-line bg-surface-2/50 p-3"
              >
                <h2 className="mb-3 flex items-center justify-between px-1 text-sm font-semibold">
                  {columna.titulo}
                  <span className="text-xs font-normal text-muted tabular-nums">
                    {propios.length}
                  </span>
                </h2>

                {propios.length === 0 && (
                  <p className="px-1 pb-2 text-xs text-muted">Nada por aquí.</p>
                )}

                <ul className="space-y-2">
                  {propios.map((incident) => (
                    <li
                      key={incident._id}
                      className="rounded-lg border border-line bg-surface p-3"
                    >
                      <p
                        className={`text-sm ${incident.status === "done" ? "text-muted line-through" : ""}`}
                      >
                        {incident.title}
                      </p>

                      {incident.detail && (
                        <p className="mt-1 text-xs text-muted">{incident.detail}</p>
                      )}

                      <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-muted">
                        <Badge tone={PRIORIDAD[incident.priority].tono}>
                          {PRIORIDAD[incident.priority].texto}
                        </Badge>
                        <Badge tone="neutral">{CATEGORIA[incident.category]}</Badge>
                        <Badge
                          tone={incident.createdBy.kind === "user" ? "neutral" : "accent"}
                        >
                          {incident.createdBy.label}
                        </Badge>
                        <time>{relativeTime(incident.openedAt)}</time>
                      </div>

                      <div className="mt-2 flex gap-1">
                        <Button
                          className="px-2 py-1 text-xs"
                          onClick={() =>
                            void cambiarEstado({
                              incidentId: incident._id as Id<"incidents">,
                              status: SIGUIENTE[incident.status],
                            })
                          }
                        >
                          Mover a {SIGUIENTE[incident.status] === "pending"
                            ? "pendiente"
                            : SIGUIENTE[incident.status] === "in_progress"
                              ? "en curso"
                              : "listo"}
                        </Button>
                        <Button
                          variant="danger"
                          className="px-2 py-1 text-xs"
                          onClick={() =>
                            void borrar({ incidentId: incident._id as Id<"incidents"> })
                          }
                        >
                          Borrar
                        </Button>
                      </div>
                    </li>
                  ))}
                </ul>
              </section>
            );
          })}
        </div>
      )}
    </div>
  );
}
