import { describe, expect, test } from "vitest";
import { api, internal } from "@/convex/_generated/api";
import { triageByRules } from "@/convex/lib/triage";
import { CONFIDENCE_FLOOR } from "@/convex/lib/classification";
import { backend, persona } from "./ayuda";

/**
 * El triage por reglas es el plan B cuando el modelo no está disponible. Estas
 * pruebas cuidan las dos cosas que lo harían peligroso: que mande una queja de
 * seguridad al bote de spam, y que suene tan seguro de sí mismo que nadie lo
 * revise.
 */
const mensaje = (body: string) => ({
  channel: "whatsapp",
  sender: "+52 33 4455 6677",
  body,
});

describe("triage por reglas", () => {
  test("una queja de mantenimiento se ve como queja", () => {
    const resultado = triageByRules(
      mensaje(
        "Otra vez el portón de acceso no funciona, ya van tres veces este mes y es pésimo el servicio de mantenimiento.",
      ),
    );

    expect(resultado.category).toBe("complaint");
    expect(resultado.confidence).toBeGreaterThanOrEqual(CONFIDENCE_FLOOR);
    expect(resultado.reason).toContain("no funciona");
  });

  test("una duda de reglamento se ve como duda de reglamento", () => {
    const resultado = triageByRules(
      mensaje("Buenas, ¿el reglamento dice si se permite tener dos perros en la casa?"),
    );

    expect(resultado.category).toBe("rule_question");
    expect(resultado.confidence).toBeGreaterThanOrEqual(CONFIDENCE_FLOOR);
  });

  test("una pregunta de cuota se ve como duda de cuota", () => {
    const resultado = triageByRules(
      mensaje("¿Cuánto debo de cuota de mantenimiento? No me llegó el recibo este mes."),
    );

    expect(resultado.category).toBe("dues_question");
    expect(resultado.confidence).toBeGreaterThanOrEqual(CONFIDENCE_FLOOR);
  });

  test("una petición de visita se ve como solicitud de visita", () => {
    const resultado = triageByRules(
      mensaje("Mi cuñado va a venir el sábado, ¿le autorizan la entrada?"),
    );

    expect(resultado.category).toBe("visit_request");
    expect(resultado.confidence).toBeGreaterThanOrEqual(CONFIDENCE_FLOOR);
  });

  test("la publicidad se ve como publicidad", () => {
    const resultado = triageByRules(
      mensaje("ÚLTIMA OPORTUNIDAD!!! Duplica tus ventas, da click aquí para tu premio"),
    );

    expect(resultado.category).toBe("spam");
    // A spam no se le sugiere respuesta: contestarle a un bot es regalarle
    // confirmación de que el número existe.
    expect(resultado.suggestedReply).toBe("");
  });

  test("escribir en mayúsculas cuenta como señal de publicidad", () => {
    const gritado = triageByRules(mensaje("COMPRA AHORA Y GANA DINERO DESDE CASA"));
    expect(gritado.category).toBe("spam");
  });

  test("lo que no encaja en nada se queda para una persona", () => {
    const resultado = triageByRules(
      mensaje("Buenas tardes, ¿la oficina de administración abre los sábados?"),
    );

    expect(resultado.category).toBe("other");
    // Por debajo del piso, `applyClassification` deja el mensaje en "new".
    expect(resultado.confidence).toBeLessThan(CONFIDENCE_FLOOR);
  });

  /**
   * La más importante. Un mensaje que se queja del portón *y* pregunta por su
   * cuota es justo donde una lista de palabras se equivoca, así que no se
   * autoclasifica: se marca con poca confianza y lo ve alguien.
   */
  test("un mensaje ambiguo no se autoclasifica", () => {
    const resultado = triageByRules(
      mensaje("Otra vez no funciona el portón y de paso, ¿cuánto debo de cuota?"),
    );

    expect(resultado.confidence).toBeLessThan(CONFIDENCE_FLOOR);
  });

  test("nunca inventa montos de cuota, horarios de visita ni códigos de acceso", () => {
    const respuestas = [
      "Otra vez no funciona el portón",
      "¿Cuánto debo de cuota?",
      "¿La oficina abre los sábados?",
    ].map((texto) => triageByRules(mensaje(texto)).suggestedReply);

    for (const respuesta of respuestas) {
      expect(respuesta).not.toMatch(/\$\s?\d/);
      expect(respuesta).not.toMatch(/\b\d{1,2} de (enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\b/i);
      expect(respuesta).not.toMatch(/\b(mañana|hoy mismo|en \d+ d[ií]as)\b/i);
      expect(respuesta).not.toMatch(/código [a-z0-9]{4,}/i);
    }
  });

  test("cuando el modelo no está, la bandeja no se queda a ciegas", async () => {
    // Sin llave de Gemini, que es exactamente el estado de una cuenta que
    // agotó su cupo gratuito o de una API caída: el mensaje tiene que terminar
    // clasificado, y tiene que decir que lo hicieron las reglas y por qué.
    delete process.env.GEMINI_API_KEY;

    const t = backend();
    const norte = t.withIdentity(persona("user_a", "org_norte"));
    await norte.mutation(api.workspaces.ensure, {});

    const { messageId } = await t.mutation(internal.messages.receiveOnce, {
      orgId: "org_norte",
      eventId: "evt_sin_modelo",
      channel: "whatsapp",
      sender: "+52 33 4455 6677",
      body: "Otra vez no funciona el portón, ya van tres veces y nadie viene a revisar.",
    });

    const resultado = await norte.action(api.classify.now, { messageId: messageId! });

    expect(resultado.source).toBe("rules");
    expect(resultado.category).toBe("complaint");
    expect(resultado.fallbackReason).toMatch(/GEMINI_API_KEY/);

    const [mensaje] = await norte.query(api.messages.list, {});
    expect(mensaje.category).toBe("complaint");
    expect(mensaje.classifiedBy).toBe("rules");
    // El motivo por el que no lo hizo el modelo se queda escrito: esconderlo
    // hace que nadie lo arregle.
    expect(mensaje.classifyError).toMatch(/GEMINI_API_KEY/);

    // Y no se cobró nada: las reglas no llaman a nadie.
    expect((await norte.query(api.usage.summary, {})).calls).toBe(0);
  });

  test("la confianza nunca llega a donde llegaría un modelo", () => {
    const resultado = triageByRules(
      mensaje(
        "Queja: hubo un asalto en la caseta anoche y nadie contesta, es pésimo el servicio de seguridad.",
      ),
    );

    // Aunque todas las señales apunten al mismo lado, esto es una lista de
    // palabras. El tope existe para que la interfaz nunca lo presente como una
    // certeza.
    expect(resultado.confidence).toBeLessThanOrEqual(0.75);
  });
});
