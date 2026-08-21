import { describe, expect, test } from "vitest";
import { z } from "zod";
import { TOOLS, toGeminiTools, toolsFor } from "@/lib/tools";
import { SCOPES } from "@/convex/lib/principal";
import { priceUsage, rateFor, addUsage, EMPTY_USAGE } from "@/convex/lib/pricing";
import { monthKey, dayKey, personalWorkspace } from "@/convex/lib/ids";
import { mensajeDeError } from "@/lib/errores";

/**
 * El catálogo de herramientas es el contrato del producto: es lo que ve un
 * agente de fuera. Estas pruebas cuidan que no se rompa por descuido —un nombre
 * repetido, una descripción que dice qué hace en vez de cuándo usarla, un campo
 * sin explicación— porque nada de eso truena: solo hace que el agente se
 * equivoque, que es peor.
 */
describe("catálogo de herramientas", () => {
  test("los nombres no se repiten y están en inglés con guion bajo", () => {
    const nombres = TOOLS.map((tool) => tool.name);
    expect(new Set(nombres).size).toBe(nombres.length);
    for (const nombre of nombres) {
      expect(nombre).toMatch(/^[a-z][a-z0-9_]*$/);
    }
  });

  test("cada herramienta declara un permiso que existe", () => {
    for (const tool of TOOLS) {
      expect(SCOPES).toContain(tool.scope);
    }
  });

  test("una herramienta que escribe no se declara de solo lectura", () => {
    for (const tool of TOOLS) {
      const escribe = tool.scope.endsWith(":write");
      expect(tool.readOnly).toBe(!escribe);
    }
  });

  test("las descripciones dicen cuándo usarla, no solo qué hace", () => {
    for (const tool of TOOLS) {
      expect(tool.description.length).toBeGreaterThan(60);
      // "Úsala cuando..." es la parte que el modelo necesita para decidir.
      expect(tool.description.toLowerCase()).toContain("úsala");
    }
  });

  test("cada campo de entrada trae su explicación", () => {
    for (const tool of TOOLS) {
      const schema = z.toJSONSchema(tool.input) as {
        properties?: Record<string, { description?: string }>;
      };
      for (const [campo, definicion] of Object.entries(schema.properties ?? {})) {
        expect(
          definicion.description,
          `${tool.name}.${campo} no tiene .describe()`,
        ).toBeTruthy();
      }
    }
  });

  test("el esquema que ve la API de Gemini sale limpio", () => {
    const tools = toGeminiTools();
    expect(tools).toHaveLength(TOOLS.length);

    for (const tool of tools) {
      // Gemini quiere los tipos en mayúsculas, no el "object" de JSON Schema.
      expect(tool.parameters.type).toBe("OBJECT");
      expect(tool.parameters).not.toHaveProperty("$schema");
      expect(tool.parameters).not.toHaveProperty("additionalProperties");
    }
  });

  test("una credencial limitada solo ve sus herramientas", () => {
    const soloLectura = toolsFor(["messages:read"]);
    expect(soloLectura.length).toBeGreaterThan(0);
    expect(soloLectura.every((tool) => tool.readOnly)).toBe(true);
    expect(toolsFor("all")).toHaveLength(TOOLS.length);
  });
});

describe("precios", () => {
  test("cobra entrada y salida al precio de Gemini Flash", () => {
    const uso = priceUsage("gemini-3.7-flash", {
      promptTokenCount: 1_000_000,
      candidatesTokenCount: 1_000_000,
    });

    // 0.75 (entrada) + 3.75 (salida) por millón de tokens.
    expect(uso.costUsd).toBeCloseTo(4.5, 4);
  });

  test("un modelo con sufijo de versión cuesta lo mismo que su alias", () => {
    expect(rateFor("gemini-3.7-flash-001")).toEqual(rateFor("gemini-3.7-flash"));
  });

  test("un modelo desconocido no truena: cuesta cero", () => {
    expect(rateFor("gemini-lo-que-salga-el-año-que-viene")).toBeUndefined();
    expect(
      priceUsage("gemini-lo-que-salga", { promptTokenCount: 500 }).costUsd,
    ).toBe(0);
  });

  test("los usos se suman turno por turno", () => {
    const uno = priceUsage("gemini-3.7-flash", { promptTokenCount: 1000 });
    const total = addUsage(addUsage(EMPTY_USAGE, uno), uno);
    expect(total.inputTokens).toBe(2000);
    expect(total.costUsd).toBeCloseTo(uno.costUsd * 2, 8);
  });
});

describe("llaves de tiempo y espacio", () => {
  test("el mes se corta en horario de México, no en UTC", () => {
    // 1 de septiembre de 2026, 02:00 UTC = 31 de agosto, 20:00 en la Ciudad de
    // México. El corte del mes tiene que cuadrar con el estado de cuenta de
    // quien lo lee.
    const instante = Date.parse("2026-09-01T02:00:00Z");
    expect(monthKey(instante)).toBe("2026-08");
    expect(dayKey(instante)).toBe("2026-08-31");
  });

  test("el espacio personal se marca aparte de una organización", () => {
    expect(personalWorkspace("user_123")).toBe("user:user_123");
  });
});

describe("mensajes de error", () => {
  test("saca el texto que sí se escribió para una persona", () => {
    const crudo =
      "[Request ID: abc123] Server Error\nUncaught AccessError: Ese incidente no existe en este espacio. at handler (../convex/incidents.ts:88:4)";
    expect(mensajeDeError(new Error(crudo))).toBe(
      "Ese incidente no existe en este espacio.",
    );
  });

  test("un error sin forma conocida no se inventa", () => {
    expect(mensajeDeError(new Error("se cayó la red"))).toBe("se cayó la red");
  });
});
