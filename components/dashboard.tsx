"use client";

import Link from "next/link";
import { useConvexAuth, useQuery } from "convex/react";
import { api } from "@/convex/_generated/api";
import { Badge, Card, Skeleton, money, number } from "@/components/ui";
import { BudgetBar } from "@/components/budget-bar";

/**
 * La primera pantalla después de entrar.
 *
 * Contesta tres preguntas en un vistazo —qué falta atender, quién llega hoy,
 * cuánto llevamos gastado— y no una más. Un tablero que intenta contestar diez
 * no contesta ninguna.
 */
function startOfToday(): number {
  const now = new Date();
  return new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
}

export function Dashboard() {
  const { isAuthenticated } = useConvexAuth();
  const skip = isAuthenticated ? {} : "skip";

  const workspace = useQuery(api.workspaces.get, skip);
  const stats = useQuery(api.messages.stats, skip);
  const visitasHoy = useQuery(
    api.visits.agenda,
    isAuthenticated
      ? { from: startOfToday(), to: startOfToday() + 24 * 60 * 60 * 1000 }
      : "skip",
  );
  const uso = useQuery(api.usage.summary, skip);

  if (workspace === undefined || stats === undefined) {
    return <Skeleton lines={3} />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center gap-3">
        <h1 className="text-xl font-semibold tracking-tight">
          {workspace?.displayName ?? "Tu fraccionamiento"}
        </h1>
        {workspace?.personal && <Badge>espacio personal</Badge>}
      </div>

      <div className="grid gap-4 sm:grid-cols-3">
        <Tarjeta
          href="/bandeja"
          titulo="Sin atender"
          valor={number.format(stats.new)}
          pie={
            stats.new === 0
              ? "La bandeja está limpia."
              : "Mensajes esperando respuesta."
          }
          alerta={stats.new > 0}
        />
        <Tarjeta
          href="/visitas"
          titulo="Visitas hoy"
          valor={visitasHoy === undefined ? "…" : number.format(visitasHoy.length)}
          pie="Agendadas para hoy."
        />
        <Tarjeta
          href="/ajustes"
          titulo={`Gasto de ${uso?.budget.month ?? "este mes"}`}
          valor={uso === undefined ? "…" : money.format(uso.budget.spentUsd)}
          pie={
            uso === undefined
              ? ""
              : `${number.format(uso.calls)} llamadas al modelo`
          }
        />
      </div>

      {uso && <BudgetBar budget={uso.budget} />}

      <Card>
        <h2 className="text-sm font-semibold">Por dónde empezar</h2>
        <ol className="mt-3 space-y-2 text-sm text-muted">
          <li>
            1. En{" "}
            <Link href="/bandeja" className="text-ink underline">
              Bandeja
            </Link>
            , carga datos de ejemplo y manda un mensaje simulado: entra por el
            webhook real, firmado, y se clasifica solo.
          </li>
          <li>
            2. En{" "}
            <Link href="/chat" className="text-ink underline">
              Asistente
            </Link>
            , pídele «¿quién vive en Privada Roble 12?» y luego «agenda una
            visita para mañana a las 5pm».
          </li>
          <li>
            3. En{" "}
            <Link href="/ajustes" className="text-ink underline">
              Ajustes
            </Link>
            , genera una llave de API y conecta tu propio agente por MCP a las
            mismas herramientas.
          </li>
        </ol>
      </Card>
    </div>
  );
}

function Tarjeta({
  href,
  titulo,
  valor,
  pie,
  alerta = false,
}: {
  href: string;
  titulo: string;
  valor: string;
  pie: string;
  alerta?: boolean;
}) {
  return (
    <Link
      href={href}
      className="rounded-xl border border-line bg-surface p-5 transition hover:border-accent/50"
    >
      <p className="text-sm text-muted">{titulo}</p>
      <p
        className={`mt-1 text-2xl font-semibold tabular-nums ${alerta ? "text-accent" : ""}`}
      >
        {valor}
      </p>
      <p className="mt-1 text-xs text-muted">{pie}</p>
    </Link>
  );
}
