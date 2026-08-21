import { randomUUID } from "node:crypto";
import { api } from "@/convex/_generated/api";
import { convexForUser, requireSession, UnauthorizedError } from "@/lib/session";
import { signPayload } from "@/convex/lib/signature";
import { log, requestId } from "@/lib/log";

/**
 * El botón «Simular mensaje entrante».
 *
 * No inserta nada en la base: firma un evento y lo manda por la puerta de
 * enfrente, al mismo webhook que usaría un proveedor de WhatsApp de verdad.
 * Así lo que se prueba en la demo es el camino real —firma, ventana de
 * tiempo, idempotencia, clasificación programada— y no un atajo que en
 * producción no existe.
 *
 * El secreto se queda del lado del servidor; el navegador nunca lo ve.
 */
const EJEMPLOS = [
  {
    channel: "whatsapp" as const,
    sender: "+52 33 4455 6677",
    body: "Buenas, ¿el reglamento permite tener dos perros en la casa? Quiero adoptar otro.",
  },
  {
    channel: "whatsapp" as const,
    sender: "+52 55 8899 1122",
    body: "Otra vez se está saliendo agua del jardín de junto, ya es la tercera vez este mes y nadie viene a revisar.",
  },
  {
    channel: "web" as const,
    sender: "sin-registro@correo.com",
    body: "Mi cuñado va a venir el sábado como a las 5, ¿le pueden dejar pasado el código de acceso?",
  },
  {
    channel: "email" as const,
    sender: "residente@correo.mx",
    body: "Buen día, ¿me confirman cuánto debo de cuota de mantenimiento? No me llegó el recibo este mes.",
  },
  {
    channel: "web" as const,
    sender: "promos@nodeberia.com",
    body: "ÚLTIMA OPORTUNIDAD!!! Duplica tus ventas con este truco, click aquí",
  },
];

export async function POST(request: Request) {
  const id = requestId(request);

  let session;
  try {
    session = await requireSession();
  } catch (error) {
    if (error instanceof UnauthorizedError) {
      return Response.json({ error: error.message }, { status: 401 });
    }
    throw error;
  }

  const convex = await convexForUser();

  // La URL y el secreto los deriva Convex a partir de su llave maestra. Next no
  // guarda ninguno de los dos: los pide cuando los necesita.
  let destino;
  try {
    destino = await convex.action(api.workspaces.signingSecret, {});
  } catch (error) {
    return Response.json(
      { error: (error as Error).message },
      { status: 503 },
    );
  }

  if (!destino.url.startsWith("http")) {
    return Response.json(
      {
        error:
          "Convex no sabe cuál es su propia URL pública. Vuelve a correr `bunx convex dev`.",
      },
      { status: 503 },
    );
  }

  const ejemplo = EJEMPLOS[Math.floor(Math.random() * EJEMPLOS.length)];
  const payload = JSON.stringify({ eventId: randomUUID(), ...ejemplo });
  const timestamp = Date.now();

  const response = await fetch(destino.url, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "x-timestamp": String(timestamp),
      "x-signature": await signPayload(destino.secret, timestamp, payload),
    },
    body: payload,
  });

  const body = await response.json().catch(() => ({ error: "respuesta ilegible" }));
  log.info("simular: evento enviado", {
    requestId: id,
    orgId: session.orgId,
    route: "/api/simular",
    status: response.status,
  });

  return Response.json(body, { status: response.status });
}
