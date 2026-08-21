import { defineConfig } from "vitest/config";
import { fileURLToPath } from "node:url";

/**
 * Las pruebas corren contra un backend de Convex de mentiras (`convex-test`),
 * en el mismo runtime que usa Convex de verdad. No hace falta levantar nada:
 * `bun run test` funciona en una laptop recién clonada y en CI igual.
 */
export default defineConfig({
  test: {
    // El runtime de Convex es este, no Node: si algo se te cuela que solo existe
    // en Node —`node:crypto`, por ejemplo— la prueba truena aquí y no en
    // producción.
    environment: "edge-runtime",
    server: { deps: { inline: ["convex-test"] } },
    include: ["tests/**/*.test.ts"],
  },
  resolve: {
    alias: { "@": fileURLToPath(new URL(".", import.meta.url)) },
  },
});
