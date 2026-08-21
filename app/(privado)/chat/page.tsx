"use client";

import { useEffect, useRef, useState } from "react";
import { useConvexAuth, useQuery, useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";
import {
  Badge,
  Button,
  EmptyState,
  ErrorNote,
  PageHeader,
  inputClass,
  money,
} from "@/components/ui";
import { BudgetBar } from "@/components/budget-bar";
import { mensajeDeError } from "@/lib/errores";

/**
 * El chat con el asistente.
 *
 * Lo que hay que fijarse mientras corre: debajo de cada respuesta aparece qué
 * herramientas usó y cuánto costó el turno. Un agente que trabaja a puerta
 * cerrada es un agente que ninguna mesa directiva deja operar solo; enseñar
 * las herramientas y el costo es lo que convierte «magia» en «herramienta de
 * trabajo».
 */
type Evento =
  | { type: "texto"; delta: string }
  | { type: "herramienta"; nombre: string; titulo: string; resumen?: string; ok?: boolean }
  | { type: "aviso"; mensaje: string }
  | { type: "error"; error: string }
  | { type: "fin"; uso: { costUsd: number }; herramientas: number };

type Traza = { titulo: string; resumen?: string; ok?: boolean };

const EJEMPLOS = [
  "¿Quién vive en Privada Roble 12?",
  "¿Qué hay sin atender en la bandeja?",
  "Agenda una visita para mañana a las 5pm en Manzana 3, Casa 8",
];

export default function ChatPage() {
  const { isAuthenticated } = useConvexAuth();
  const skip = isAuthenticated ? {} : "skip";

  const history = useQuery(api.chat.history, skip);
  const uso = useQuery(api.usage.summary, skip);
  const limpiar = useMutation(api.chat.clear);

  const [entrada, setEntrada] = useState("");
  const [parcial, setParcial] = useState("");
  const [traza, setTraza] = useState<Traza[]>([]);
  const [aviso, setAviso] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [enviando, setEnviando] = useState(false);
  const abort = useRef<AbortController | null>(null);
  const final = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    final.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [history, parcial, traza]);

  async function enviar(texto: string) {
    const message = texto.trim();
    if (message.length === 0 || enviando) return;

    setEntrada("");
    setParcial("");
    setTraza([]);
    setAviso(null);
    setError(null);
    setEnviando(true);

    const controller = new AbortController();
    abort.current = controller;

    try {
      const response = await fetch("/api/agente", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message }),
        signal: controller.signal,
      });

      if (!response.ok || !response.body) {
        const detalle = (await response.json().catch(() => ({}))) as {
          error?: string;
        };
        throw new Error(detalle.error ?? `El servidor contestó ${response.status}`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";

      // SSE: un evento por bloque, separados con línea en blanco.
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });
        const bloques = buffer.split("\n\n");
        buffer = bloques.pop() ?? "";

        for (const bloque of bloques) {
          const linea = bloque.trim();
          if (!linea.startsWith("data: ")) continue;

          const dato = JSON.parse(linea.slice(6)) as Evento;
          if (dato.type === "texto") setParcial((antes) => antes + dato.delta);
          if (dato.type === "aviso") setAviso(dato.mensaje);
          if (dato.type === "error") setError(dato.error);
          if (dato.type === "herramienta") {
            setTraza((antes) => {
              const yaEsta = antes.findIndex(
                (item) => item.titulo === dato.titulo && item.resumen === undefined,
              );
              const entrada: Traza = {
                titulo: dato.titulo,
                resumen: dato.resumen,
                ok: dato.ok,
              };
              if (dato.resumen === undefined) return [...antes, entrada];
              if (yaEsta === -1) return [...antes, entrada];
              const copia = [...antes];
              copia[yaEsta] = entrada;
              return copia;
            });
          }
          // Al llegar "fin" la respuesta ya está guardada en Convex y el
          // historial la va a pintar. Si esperáramos al cierre del stream, se
          // vería dos veces durante ese instante.
          if (dato.type === "fin") {
            setParcial("");
            setTraza([]);
          }
        }
      }
    } catch (problema) {
      if ((problema as Error).name !== "AbortError") {
        setError(mensajeDeError(problema));
      }
    } finally {
      setEnviando(false);
      setParcial("");
      abort.current = null;
    }
  }

  const vacio = history !== undefined && history.length === 0 && !parcial;

  return (
    <div className="space-y-5">
      <PageHeader
        title="Asistente"
        actions={
          history && history.length > 0 ? (
            <Button onClick={() => void limpiar({})}>Limpiar conversación</Button>
          ) : undefined
        }
      >
        Las herramientas que usa son las mismas que publica el servidor MCP: si
        conectas tu propia agente con una llave de API, opera exactamente igual.
      </PageHeader>

      {uso && uso.budget.warning && <BudgetBar budget={uso.budget} />}

      {vacio && (
        <EmptyState title="Pregúntale algo">
          <span className="mt-3 flex flex-wrap justify-center gap-2">
            {EJEMPLOS.map((ejemplo) => (
              <button
                key={ejemplo}
                onClick={() => void enviar(ejemplo)}
                className="rounded-lg border border-line px-3 py-1.5 text-xs text-ink hover:bg-surface-2"
              >
                {ejemplo}
              </button>
            ))}
          </span>
        </EmptyState>
      )}

      <div className="space-y-4">
        {history?.map((mensaje) => (
          <div key={mensaje._id}>
            <div
              className={
                mensaje.role === "user"
                  ? "ml-auto max-w-[85%] rounded-2xl rounded-br-sm bg-accent px-4 py-2.5 text-sm text-accent-ink"
                  : "mr-auto max-w-[85%] rounded-2xl rounded-bl-sm border border-line bg-surface px-4 py-2.5 text-sm"
              }
            >
              <p className="whitespace-pre-wrap">{mensaje.body}</p>
            </div>

            {mensaje.role === "assistant" && (
              <div className="mr-auto mt-1.5 flex max-w-[85%] flex-wrap items-center gap-2 text-xs text-muted">
                {mensaje.toolCalls.map((llamada, indice) => (
                  <Badge key={indice} tone={llamada.ok ? "neutral" : "danger"}>
                    {llamada.name}
                    {llamada.summary ? ` · ${llamada.summary}` : ""}
                  </Badge>
                ))}
                {mensaje.costUsd !== null && (
                  <span className="tabular-nums">{money.format(mensaje.costUsd)}</span>
                )}
              </div>
            )}
          </div>
        ))}

        {traza.map((item, indice) => (
          <p
            key={`${item.titulo}-${indice}`}
            className="text-xs text-muted"
            aria-live="polite"
          >
            {item.resumen === undefined ? (
              <span className="pulso">▸ {item.titulo}…</span>
            ) : (
              <span className={item.ok ? "" : "text-danger"}>
                ▸ {item.titulo} — {item.resumen}
              </span>
            )}
          </p>
        ))}

        {parcial && (
          <div className="mr-auto max-w-[85%] rounded-2xl rounded-bl-sm border border-line bg-surface px-4 py-2.5 text-sm">
            <p className="whitespace-pre-wrap">{parcial}</p>
          </div>
        )}

        <div ref={final} />
      </div>

      {aviso && (
        <p className="rounded-lg border border-warn/40 bg-warn/10 px-4 py-2.5 text-sm text-warn">
          {aviso}
        </p>
      )}
      {error && <ErrorNote>{error}</ErrorNote>}

      <form
        onSubmit={(evento) => {
          evento.preventDefault();
          void enviar(entrada);
        }}
        className="sticky bottom-4 flex gap-2 rounded-xl border border-line bg-surface p-2"
      >
        <input
          value={entrada}
          onChange={(evento) => setEntrada(evento.target.value)}
          placeholder="Escríbele al asistente…"
          aria-label="Mensaje para el asistente"
          className={`${inputClass} border-transparent`}
        />
        {enviando ? (
          <Button type="button" onClick={() => abort.current?.abort()}>
            Detener
          </Button>
        ) : (
          <Button type="submit" variant="primary" disabled={entrada.trim().length === 0}>
            Enviar
          </Button>
        )}
      </form>

      {uso && uso.calls > 0 && (
        <p className="text-xs text-muted">
          {uso.calls} llamadas este mes · {uso.inputTokens.toLocaleString("es-MX")}{" "}
          tokens de entrada · {uso.outputTokens.toLocaleString("es-MX")} de salida ·{" "}
          <span className="font-medium text-ink">
            {money.format(uso.budget.spentUsd)}
          </span>
        </p>
      )}
    </div>
  );
}
