import { describe, expect, test, vi, afterEach } from "vitest";
import { api, internal } from "@/convex/_generated/api";
import { backend, persona } from "./ayuda";

afterEach(() => {
  vi.useRealTimers();
});

/**
 * La cubeta de fichas y el guardián del gasto: los dos frenos que evitan que un
 * agente con un bucle se lleve la factura del mes en una tarde.
 */
describe("tope de peticiones", () => {
  test("deja pasar la ráfaga y frena la siguiente", async () => {
    const t = backend();
    const persona1 = t.withIdentity(persona("user_a", "org_norte"));
    const limite = { bucket: "agent", capacity: 3, refillPerMinute: 6 };

    const veredictos = [];
    for (let i = 0; i < 4; i++) {
      veredictos.push(await persona1.mutation(api.rateLimit.consume, limite));
    }

    expect(veredictos.map((v) => v.allowed)).toEqual([true, true, true, false]);
    expect(veredictos[3].retryAfterMs).toBeGreaterThan(0);
  });

  test("la cubeta se rellena con el tiempo", async () => {
    const t = backend();
    const limite = {
      orgId: "org_norte",
      actorId: "user_a",
      bucket: "agent",
      capacity: 2,
      refillPerMinute: 60,
    };

    await t.mutation(internal.rateLimit.consumeInternal, limite);
    await t.mutation(internal.rateLimit.consumeInternal, limite);
    expect(
      (await t.mutation(internal.rateLimit.consumeInternal, limite)).allowed,
    ).toBe(false);

    // 60 por minuto es una ficha por segundo: dos segundos después vuelve a
    // haber con qué.
    vi.setSystemTime(Date.now() + 2_000);
    expect(
      (await t.mutation(internal.rateLimit.consumeInternal, limite)).allowed,
    ).toBe(true);
  });

  test("cada fraccionamiento tiene su propia cubeta", async () => {
    const t = backend();
    const limite = { bucket: "agent", capacity: 1, refillPerMinute: 1 };

    const norte = t.withIdentity(persona("user_a", "org_norte"));
    const sur = t.withIdentity(persona("user_b", "org_sur"));

    expect((await norte.mutation(api.rateLimit.consume, limite)).allowed).toBe(true);
    expect((await norte.mutation(api.rateLimit.consume, limite)).allowed).toBe(false);
    // Que Norte se haya acabado la suya no puede dejar sin servicio a Sur.
    expect((await sur.mutation(api.rateLimit.consume, limite)).allowed).toBe(true);
  });
});

describe("presupuesto", () => {
  test("suma el gasto y avisa antes de acabarse", async () => {
    const t = backend();
    const norte = t.withIdentity(persona("user_a", "org_norte"));
    await norte.mutation(api.workspaces.ensure, {});
    await norte.mutation(api.workspaces.update, { monthlyBudgetUsd: 10 });

    await norte.mutation(api.usage.record, {
      kind: "agent",
      model: "gemini-3.7-flash",
      inputTokens: 1000,
      outputTokens: 500,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      costUsd: 8.5,
    });

    const resumen = await norte.query(api.usage.summary, {});
    expect(resumen.calls).toBe(1);
    expect(resumen.budget.spentUsd).toBeCloseTo(8.5);
    expect(resumen.budget.warning).toBe(true);
    expect(resumen.budget.exhausted).toBe(false);
    expect(resumen.budget.remainingUsd).toBeCloseTo(1.5);
  });

  test("al pasarse del tope, se marca agotado", async () => {
    const t = backend();
    const norte = t.withIdentity(persona("user_a", "org_norte"));
    await norte.mutation(api.workspaces.ensure, {});
    await norte.mutation(api.workspaces.update, { monthlyBudgetUsd: 1 });

    await norte.mutation(api.usage.record, {
      kind: "agent",
      model: "gemini-3.7-flash",
      inputTokens: 10,
      outputTokens: 10,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      costUsd: 1.2,
    });

    const resumen = await norte.query(api.usage.summary, {});
    expect(resumen.budget.exhausted).toBe(true);
  });

  test("el gasto de un fraccionamiento no le cuenta al otro", async () => {
    const t = backend();
    const norte = t.withIdentity(persona("user_a", "org_norte"));
    const sur = t.withIdentity(persona("user_b", "org_sur"));
    await norte.mutation(api.workspaces.ensure, {});
    await sur.mutation(api.workspaces.ensure, {});

    await norte.mutation(api.usage.record, {
      kind: "agent",
      model: "gemini-3.7-flash",
      inputTokens: 10,
      outputTokens: 10,
      cacheReadTokens: 0,
      cacheWriteTokens: 0,
      costUsd: 5,
    });

    expect((await sur.query(api.usage.summary, {})).budget.spentUsd).toBe(0);
  });

  test("un presupuesto absurdo se rechaza", async () => {
    const t = backend();
    const norte = t.withIdentity(persona("user_a", "org_norte"));
    await norte.mutation(api.workspaces.ensure, {});

    await expect(
      norte.mutation(api.workspaces.update, { monthlyBudgetUsd: 999_999 }),
    ).rejects.toThrow(/dedo de más/);
  });
});
