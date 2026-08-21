import type { Metadata } from "next";
import { envReport } from "@/lib/env";
import { estadoDelModelo } from "@/lib/estado-modelo";
import { Ajustes } from "@/components/ajustes";
import { Badge, Card, PageHeader } from "@/components/ui";

export const metadata: Metadata = { title: "Ajustes" };

/**
 * Ajustes.
 *
 * El bloque de arriba lo pinta el servidor porque es lo único que el navegador
 * no puede saber: qué variables de entorno están puestas y si el modelo
 * responde. Nunca se manda el valor de una variable, solo si existe.
 */
export default async function AjustesPage() {
  const entorno = envReport();
  const modelo = await estadoDelModelo();

  return (
    <div className="space-y-8">
      <PageHeader title="Ajustes">
        El presupuesto, las llaves con las que otros agentes operan este
        fraccionamiento, por dónde entran los mensajes y el rastro de quién
        hizo qué.
      </PageHeader>

      <Card>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-sm font-semibold">Gemini</h2>
          {modelo.ok ? (
            <Badge tone="ok">responde</Badge>
          ) : (
            <Badge tone="warn">{modelo.estado.replace("-", " ")}</Badge>
          )}
        </div>
        <p className="mt-1 text-sm text-muted">{modelo.mensaje}</p>
        {modelo.arreglo && (
          <p className="mt-1 text-sm text-muted">{modelo.arreglo}</p>
        )}
        {!modelo.ok && (
          <p className="mt-3 rounded-lg border border-warn/40 bg-warn/10 px-3 py-2 text-xs text-warn">
            Mientras el modelo no responda, la bandeja clasifica con el triage por
            reglas y lo marca como «por reglas». Todo lo demás —webhook,
            incidentes, llaves de API, presupuesto y bitácora— funciona igual.
          </p>
        )}
      </Card>

      <Card>
        <h2 className="text-sm font-semibold">Configuración del servidor</h2>
        <p className="mt-1 text-sm text-muted">
          Qué está conectado. Se revisa en el servidor y solo se dice si la
          variable existe, nunca su valor.
        </p>
        <ul className="mt-4 grid gap-2 sm:grid-cols-2">
          {entorno.map((item) => (
            <li
              key={item.name}
              className="flex items-center justify-between gap-3 rounded-lg border border-line px-3 py-2 text-sm"
            >
              <span>{item.name}</span>
              {item.ok ? (
                <Badge tone="ok">listo</Badge>
              ) : (
                <span className="text-xs text-muted">{item.hint}</span>
              )}
            </li>
          ))}
        </ul>
      </Card>

      <Ajustes />
    </div>
  );
}
