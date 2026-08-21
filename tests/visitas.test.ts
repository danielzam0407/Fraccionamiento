import { describe, expect, test } from "vitest";
import { api } from "@/convex/_generated/api";
import { backend, persona } from "./ayuda";

/**
 * La agenda de visitas: la parte del negocio que pidió conectarse a un
 * calendario. Estas pruebas cuidan el ciclo completo —agendar, entrar, salir,
 * cancelar— y que el enlace de calendario y el código de acceso salgan bien
 * formados.
 */
describe("agenda de visitas", () => {
  async function conCasa(t: ReturnType<typeof backend>) {
    const norte = t.withIdentity(persona("user_a", "org_norte"));
    await norte.mutation(api.workspaces.ensure, {});
    const { houseId } = await norte.mutation(api.houses.create, {
      address: "Privada Roble 12",
      section: "Sección Norte",
    });
    return { norte, houseId };
  }

  test("agendar genera un código único y un enlace de calendario", async () => {
    const t = backend();
    const { norte, houseId } = await conCasa(t);

    const scheduledStart = Date.now() + 60 * 60_000;
    const scheduledEnd = scheduledStart + 60 * 60_000;

    const resultado = await norte.mutation(api.visits.schedule, {
      houseId,
      visitorName: "Juan Pérez",
      scheduledStart,
      scheduledEnd,
    });

    expect(resultado.code.length).toBeGreaterThan(0);
    expect(resultado.calendarLink).toContain("calendar.google.com");
    expect(resultado.calendarLink).toContain("action=TEMPLATE");

    const [visita] = await norte.query(api.visits.list, {});
    expect(visita.status).toBe("authorized");
    expect(visita.visitorName).toBe("Juan Pérez");
  });

  test("la salida no puede ser antes que la entrada", async () => {
    const t = backend();
    const { norte, houseId } = await conCasa(t);

    await expect(
      norte.mutation(api.visits.schedule, {
        houseId,
        visitorName: "Fecha invertida",
        scheduledStart: Date.now() + 2 * 60 * 60_000,
        scheduledEnd: Date.now() + 60 * 60_000,
      }),
    ).rejects.toThrow(/después de la de entrada/);
  });

  test("el ciclo completo: agendar → entrar → salir", async () => {
    const t = backend();
    const { norte, houseId } = await conCasa(t);

    const { code } = await norte.mutation(api.visits.schedule, {
      houseId,
      visitorName: "María López",
      scheduledStart: Date.now(),
      scheduledEnd: Date.now() + 60 * 60_000,
    });

    const entrada = await norte.mutation(api.visits.checkIn, { code });
    expect(entrada.alreadyCheckedIn).toBe(false);
    expect(entrada.visit.status).toBe("checked_in");

    // Dar entrada dos veces no duplica el registro.
    const otraVez = await norte.mutation(api.visits.checkIn, { code });
    expect(otraVez.alreadyCheckedIn).toBe(true);

    const salida = await norte.mutation(api.visits.checkOut, { code });
    expect(salida.alreadyCheckedOut).toBe(false);

    const [visita] = await norte.query(api.visits.list, {});
    expect(visita.status).toBe("checked_out");
    expect(visita.checkedInAt).not.toBeNull();
    expect(visita.checkedOutAt).not.toBeNull();
  });

  test("un código que no existe se rechaza con un mensaje claro", async () => {
    const t = backend();
    const { norte } = await conCasa(t);

    await expect(
      norte.mutation(api.visits.checkIn, { code: "esto-no-existe" }),
    ).rejects.toThrow(/no corresponde a ninguna visita/);
  });

  test("cancelar quita la visita de las autorizadas, pero una que ya entró no se cancela", async () => {
    const t = backend();
    const { norte, houseId } = await conCasa(t);

    const { visitId, code } = await norte.mutation(api.visits.schedule, {
      houseId,
      visitorName: "Se cancela",
      scheduledStart: Date.now(),
      scheduledEnd: Date.now() + 60 * 60_000,
    });
    await norte.mutation(api.visits.cancel, { visitId });

    const [visita] = await norte.query(api.visits.list, {});
    expect(visita.status).toBe("cancelled");

    // Una segunda visita que ya entró no se puede cancelar.
    const { visitId: otroId, code: otroCode } = await norte.mutation(api.visits.schedule, {
      houseId,
      visitorName: "Ya entró",
      scheduledStart: Date.now(),
      scheduledEnd: Date.now() + 60 * 60_000,
    });
    await norte.mutation(api.visits.checkIn, { code: otroCode });

    await expect(
      norte.mutation(api.visits.cancel, { visitId: otroId }),
    ).rejects.toThrow(/ya entró/);

    // El código original, ya cancelado, tampoco puede entrar.
    await expect(norte.mutation(api.visits.checkIn, { code })).rejects.toThrow(
      /no se puede dejar entrar/,
    );
  });

  test("la agenda entre dos fechas trae el domicilio de la casa", async () => {
    const t = backend();
    const { norte, houseId } = await conCasa(t);

    const inicioDeHoy = new Date();
    inicioDeHoy.setHours(0, 0, 0, 0);

    await norte.mutation(api.visits.schedule, {
      houseId,
      visitorName: "Visita de hoy",
      scheduledStart: Date.now() + 60_000,
      scheduledEnd: Date.now() + 2 * 60 * 60_000,
    });

    const agenda = await norte.query(api.visits.agenda, {
      from: inicioDeHoy.getTime(),
      to: inicioDeHoy.getTime() + 24 * 60 * 60_000,
    });

    expect(agenda).toHaveLength(1);
    expect(agenda[0].houseAddress).toBe("Privada Roble 12");
  });
});
