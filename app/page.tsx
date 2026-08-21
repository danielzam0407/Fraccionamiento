import Link from "next/link";
import { Show, SignInButton } from "@clerk/nextjs";
import { Dashboard } from "@/components/dashboard";
import { BRAND } from "@/lib/brand";
import { Card } from "@/components/ui";

const PILARES = [
  {
    titulo: "Una sola definición de herramientas",
    texto:
      "«Agenda esta visita» se escribe una vez y la pueden llamar el chat de la app, tu terminal y el sistema del fraccionamiento. No hay una copia para el agente y otra para la interfaz.",
  },
  {
    titulo: "Tope de gasto que se respeta solo",
    texto:
      "Cada fraccionamiento tiene un presupuesto mensual. El agente lo revisa antes de cada llamada y se detiene cuando se acaba, con aviso a partir del 80%.",
  },
  {
    titulo: "Rastro de quién autorizó qué",
    texto:
      "Cada acción del agente queda firmada con la llave que la pidió. Es la pregunta que hace toda mesa directiva antes de dejar que un agente le toque los accesos.",
  },
];

export default function Home() {
  return (
    <div className="space-y-10">
      <Show when="signed-out">
        <section className="space-y-6 py-6">
          <p className="text-xs font-medium uppercase tracking-widest text-accent">
            {BRAND.company}
          </p>
          <h1 className="max-w-3xl text-3xl font-semibold leading-tight tracking-tight sm:text-4xl">
            El fraccionamiento, con un agente que de verdad puede operarlo.
          </h1>
          <p className="max-w-2xl text-muted">
            Entran mensajes de residentes por WhatsApp, correo y web; se
            clasifican solos; y un asistente busca al residente, contesta lo que
            sabe contestar, agenda visitas conectadas a un calendario y abre
            incidentes con lo que no. Las mismas herramientas que usa él quedan
            publicadas por MCP, así que la caseta o el sistema del
            fraccionamiento pueden operar con las mismas reglas y los mismos
            límites.
          </p>
          <div className="flex flex-wrap gap-3">
            <SignInButton mode="modal">
              <button className="rounded-lg bg-accent px-4 py-2 text-sm font-medium text-accent-ink">
                Entrar y probarlo
              </button>
            </SignInButton>
            <a
              href="https://modelcontextprotocol.io"
              target="_blank"
              rel="noreferrer"
              className="rounded-lg border border-line px-4 py-2 text-sm font-medium"
            >
              Qué es MCP
            </a>
          </div>

          <div className="grid gap-4 pt-4 sm:grid-cols-3">
            {PILARES.map((pilar) => (
              <Card key={pilar.titulo}>
                <h2 className="text-sm font-semibold">{pilar.titulo}</h2>
                <p className="mt-2 text-sm text-muted">{pilar.texto}</p>
              </Card>
            ))}
          </div>

          <p className="pt-2 text-sm text-muted">
            La sesión se valida en el servidor y cada función de la base exige
            identidad. Aunque escribas{" "}
            <Link href="/bandeja" className="underline">
              /bandeja
            </Link>{" "}
            a mano, no vas a entrar.
          </p>
        </section>
      </Show>

      <Show when="signed-in">
        <Dashboard />
      </Show>
    </div>
  );
}
