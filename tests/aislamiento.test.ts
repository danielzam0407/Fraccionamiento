import { describe, expect, test } from "vitest";
import { api } from "@/convex/_generated/api";
import { backend, persona, servicio } from "./ayuda";

/**
 * La prueba que de verdad importa.
 *
 * Todo lo demás de este repo se puede arreglar en una tarde. Que un
 * fraccionamiento vea los datos de otro, no: eso se arregla con una llamada al
 * abogado. Estas pruebas existen para que ese error no pase dos veces, y por
 * eso son las primeras del archivo.
 */
describe("un fraccionamiento no ve al de junto", () => {
  test("los incidentes de un fraccionamiento no salen en el otro", async () => {
    const t = backend();
    const norte = t.withIdentity(persona("user_a", "org_norte"));
    const sur = t.withIdentity(persona("user_b", "org_sur"));

    await norte.mutation(api.workspaces.ensure, {});
    await sur.mutation(api.workspaces.ensure, {});

    await norte.mutation(api.incidents.create, {
      title: "Revisar fuga en la caseta",
      priority: "high",
      category: "maintenance",
    });

    expect(await norte.query(api.incidents.list, {})).toHaveLength(1);
    expect(await sur.query(api.incidents.list, {})).toHaveLength(0);
  });

  test("un id ajeno no abre la puerta", async () => {
    const t = backend();
    const norte = t.withIdentity(persona("user_a", "org_norte"));
    const sur = t.withIdentity(persona("user_b", "org_sur"));

    const { incidentId } = await norte.mutation(api.incidents.create, {
      title: "Interno de Norte",
      priority: "low",
      category: "other",
    });

    // Los ids de Convex no son secretos: viajan al navegador. Que alguien tenga
    // uno no puede ser suficiente para leerlo ni moverlo.
    await expect(
      sur.mutation(api.incidents.setStatus, { incidentId, status: "done" }),
    ).rejects.toThrow(/no existe en este espacio/);
  });

  test("las visitas de un fraccionamiento tampoco cruzan", async () => {
    const t = backend();
    const norte = t.withIdentity(persona("user_a", "org_norte"));
    const sur = t.withIdentity(persona("user_b", "org_sur"));

    await norte.mutation(api.workspaces.ensure, {});
    await sur.mutation(api.workspaces.ensure, {});

    const { houseId } = await norte.mutation(api.houses.create, {
      address: "Privada Roble 12",
    });

    await norte.mutation(api.visits.schedule, {
      houseId,
      visitorName: "Un invitado",
      scheduledStart: Date.now() + 60_000,
      scheduledEnd: Date.now() + 2 * 60 * 60_000,
    });

    expect(await norte.query(api.visits.list, {})).toHaveLength(1);
    expect(await sur.query(api.visits.list, {})).toHaveLength(0);

    // Y la casa de un fraccionamiento no sirve para agendar en el otro.
    await expect(
      sur.mutation(api.visits.schedule, {
        houseId,
        visitorName: "Intento cruzado",
        scheduledStart: Date.now() + 60_000,
        scheduledEnd: Date.now() + 2 * 60 * 60_000,
      }),
    ).rejects.toThrow(/no existe en este espacio/);
  });

  test("dos personas del mismo fraccionamiento sí comparten", async () => {
    const t = backend();
    const una = t.withIdentity(persona("user_a", "org_norte"));
    const otra = t.withIdentity(persona("user_c", "org_norte"));

    await una.mutation(api.incidents.create, {
      title: "Fuga en área común",
      priority: "medium",
      category: "maintenance",
    });

    expect(await otra.query(api.incidents.list, {})).toHaveLength(1);
  });

  test("sin organización, cada quien en su espacio personal", async () => {
    const t = backend();
    const una = t.withIdentity(persona("user_solo_1"));
    const otra = t.withIdentity(persona("user_solo_2"));

    await una.mutation(api.incidents.create, {
      title: "Mío",
      priority: "low",
      category: "other",
    });

    expect(await una.query(api.incidents.list, {})).toHaveLength(1);
    expect(await otra.query(api.incidents.list, {})).toHaveLength(0);
  });
});

describe("sin credencial no se entra", () => {
  test("sin sesión, la consulta se cae", async () => {
    const t = backend();
    await expect(t.query(api.incidents.list, {})).rejects.toThrow(/No hay sesión/);
  });

  test("con un token de servicio equivocado, tampoco", async () => {
    const t = backend();
    await expect(
      t.query(api.incidents.listForService, {
        service: {
          token: "token-inventado-que-mide-mas-de-24-caracteres",
          orgId: "org_norte",
          actor: { kind: "api_key", id: "x", label: "x" },
        },
      }),
    ).rejects.toThrow(/inválido/);
  });

  test("una llave sin el permiso no puede escribir", async () => {
    const t = backend();

    await expect(
      t.mutation(api.incidents.createForService, {
        title: "Desde una llave de solo lectura",
        priority: "low",
        category: "other",
        service: servicio("org_norte", ["incidents:read"]),
      }),
    ).rejects.toThrow(/incidents:write/);
  });

  test("con el permiso correcto sí escribe, y queda firmado", async () => {
    const t = backend();
    const norte = t.withIdentity(persona("user_a", "org_norte"));

    await t.mutation(api.incidents.createForService, {
      title: "Abierto por un agente",
      priority: "medium",
      category: "security",
      service: servicio("org_norte", ["incidents:write"]),
    });

    const incidents = await norte.query(api.incidents.list, {});
    expect(incidents).toHaveLength(1);
    expect(incidents[0].createdBy.kind).toBe("api_key");
    expect(incidents[0].createdBy.label).toBe("llave de pruebas");
  });
});
