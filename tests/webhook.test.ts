import { describe, expect, test } from "vitest";
import { internal } from "@/convex/_generated/api";
import { api } from "@/convex/_generated/api";
import {
  deriveWebhookSecret,
  signPayload,
  verifySignature,
  TIMESTAMP_TOLERANCE_MS,
} from "@/convex/lib/signature";
import { backend, persona } from "./ayuda";

const SECRET = "secreto-de-pruebas";
const CUERPO = JSON.stringify({ eventId: "evt_1", body: "hola" });

describe("firma del webhook", () => {
  test("una firma válida y fresca pasa", async () => {
    const now = Date.now();
    const verdict = await verifySignature({
      secret: SECRET,
      header: await signPayload(SECRET, now, CUERPO),
      timestampHeader: String(now),
      rawBody: CUERPO,
      now,
    });

    expect(verdict.ok).toBe(true);
  });

  test("con otro secreto, no", async () => {
    const now = Date.now();
    const verdict = await verifySignature({
      secret: SECRET,
      header: await signPayload("otro-secreto", now, CUERPO),
      timestampHeader: String(now),
      rawBody: CUERPO,
      now,
    });

    expect(verdict).toEqual({
      ok: false,
      reason: "la firma no coincide",
      status: 401,
    });
  });

  test("si cambia un byte del cuerpo, no", async () => {
    const now = Date.now();
    const verdict = await verifySignature({
      secret: SECRET,
      header: await signPayload(SECRET, now, CUERPO),
      timestampHeader: String(now),
      rawBody: CUERPO.replace("hola", "adiós"),
      now,
    });

    expect(verdict.ok).toBe(false);
  });

  /**
   * Esta es la que casi nadie prueba: la firma es correcta, el cuerpo también, y
   * aun así hay que rechazarla porque es de ayer. Sin la hora dentro de lo que
   * se firma, quien vio pasar una petición válida la puede reenviar mañana.
   */
  test("una petición vieja se rechaza aunque la firma sea buena", async () => {
    const firmadaHace = Date.now() - TIMESTAMP_TOLERANCE_MS - 1_000;
    const verdict = await verifySignature({
      secret: SECRET,
      header: await signPayload(SECRET, firmadaHace, CUERPO),
      timestampHeader: String(firmadaHace),
      rawBody: CUERPO,
      now: Date.now(),
    });

    expect(verdict).toMatchObject({ ok: false, status: 400 });
  });

  test("el secreto de cada fraccionamiento es distinto", async () => {
    const maestra = "llave-maestra-de-pruebas-0123456789abcdef";
    const uno = await deriveWebhookSecret(maestra, "webhook_1");
    const otro = await deriveWebhookSecret(maestra, "webhook_2");

    expect(uno).not.toBe(otro);
    expect(uno).toHaveLength(64);
    // Derivar es determinista: el mismo espacio siempre da el mismo secreto.
    expect(await deriveWebhookSecret(maestra, "webhook_1")).toBe(uno);
  });
});

describe("idempotencia", () => {
  test("el mismo evento tres veces deja un solo mensaje", async () => {
    const t = backend();
    const norte = t.withIdentity(persona("user_a", "org_norte"));

    const entrada = {
      orgId: "org_norte",
      eventId: "evt_repetido",
      channel: "whatsapp" as const,
      sender: "+52 33 4455 6677",
      body: "Sigo esperando que revisen el portón",
    };

    const primera = await t.mutation(internal.messages.receiveOnce, entrada);
    const segunda = await t.mutation(internal.messages.receiveOnce, entrada);
    const tercera = await t.mutation(internal.messages.receiveOnce, entrada);

    expect(primera.duplicate).toBe(false);
    expect(segunda.duplicate).toBe(true);
    expect(tercera.duplicate).toBe(true);
    // El duplicado devuelve el id del mensaje que ya existía, no null: el
    // proveedor puede seguir su hilo con la misma referencia.
    expect(segunda.messageId).toBe(primera.messageId);

    expect(await norte.query(api.messages.list, {})).toHaveLength(1);
  });

  test("dos fraccionamientos pueden usar el mismo eventId sin pisarse", async () => {
    const t = backend();

    await t.mutation(internal.messages.receiveOnce, {
      orgId: "org_norte",
      eventId: "evt_1",
      channel: "web",
      sender: "a@a.mx",
      body: "uno",
    });
    const otra = await t.mutation(internal.messages.receiveOnce, {
      orgId: "org_sur",
      eventId: "evt_1",
      channel: "web",
      sender: "b@b.mx",
      body: "dos",
    });

    // El proveedor numera sus eventos por su cuenta: dos fraccionamientos
    // distintos pueden mandar el mismo eventId y son mensajes distintos.
    expect(otra.duplicate).toBe(false);
  });
});
