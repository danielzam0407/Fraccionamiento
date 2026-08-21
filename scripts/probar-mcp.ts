/**
 * Prueba el endpoint MCP como lo haría un agente de fuera: por HTTP, sin
 * navegador y sin sesión de Clerk.
 *
 * Habla el protocolo a pelo (JSON-RPC sobre Streamable HTTP) justamente para
 * demostrar que no hace falta nuestro código para consumirlo: cualquier cliente
 * MCP —Claude Code, la caseta automatizada de un fraccionamiento— ve
 * exactamente esto.
 *
 * Correr con `bun run probar-mcp`, con `bun run dev` levantado y una llave
 * generada en Ajustes → Llaves de API, puesta como PORTON_API_KEY.
 */
export {}; // sin imports, esto le dice a TypeScript que es un módulo

const URL_MCP = process.env.MCP_URL ?? "http://localhost:3000/api/mcp";
const LLAVE = process.env.PORTON_API_KEY;

if (!LLAVE) {
  console.error(
    "Falta PORTON_API_KEY. Genera una en la app (Ajustes → Llaves de API) y ponla en .env.local.",
  );
  process.exit(1);
}

let id = 0;

async function rpc(
  method: string,
  params: Record<string, unknown> = {},
  llave = LLAVE,
) {
  const response = await fetch(URL_MCP, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json, text/event-stream",
      Authorization: `Bearer ${llave}`,
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: ++id, method, params }),
  });

  if (!response.ok) {
    throw new Error(
      `${method} → HTTP ${response.status} ${await response.text()}`,
    );
  }

  const text = await response.text();
  // Streamable HTTP puede responder JSON directo o un stream SSE de un evento.
  const payload =
    text.startsWith("event:") || text.startsWith("data:")
      ? text
          .split("\n")
          .find((line) => line.startsWith("data:"))!
          .slice(5)
      : text;

  const body = JSON.parse(payload) as {
    result?: unknown;
    error?: { message: string };
  };
  if (body.error) throw new Error(`${method} → ${body.error.message}`);

  return body.result as Record<string, unknown>;
}

// 1. Que sin llave no se entre. Es lo primero que hay que poder demostrar.
const sinLlave = await fetch(URL_MCP, {
  method: "POST",
  headers: { "Content-Type": "application/json" },
  body: JSON.stringify({ jsonrpc: "2.0", id: 0, method: "tools/list" }),
});
console.log(
  `Sin credencial → HTTP ${sinLlave.status} ${sinLlave.status === 401 ? "✓" : "✗ debería ser 401"}`,
);

const inventada = await fetch(URL_MCP, {
  method: "POST",
  headers: {
    "Content-Type": "application/json",
    Authorization: "Bearer prt_llave_inventada_que_no_existe",
  },
  body: JSON.stringify({ jsonrpc: "2.0", id: 0, method: "tools/list" }),
});
console.log(
  `Con llave inventada → HTTP ${inventada.status} ${inventada.status === 401 ? "✓" : "✗ debería ser 401"}`,
);

// 2. El apretón de manos y el catálogo.
await rpc("initialize", {
  protocolVersion: "2025-06-18",
  capabilities: {},
  clientInfo: { name: "prueba-porton", version: "1.0.0" },
});

const { tools } = (await rpc("tools/list")) as {
  tools: {
    name: string;
    title?: string;
    annotations?: { readOnlyHint?: boolean };
  }[];
};

console.log(`\nHerramientas expuestas (${tools.length}):`);
for (const tool of tools) {
  const marca = tool.annotations?.readOnlyHint ? "lee" : "escribe";
  console.log(`  · ${tool.name.padEnd(22)} ${marca.padEnd(8)} ${tool.title ?? ""}`);
}

// 3. Operar de verdad contra la base.
async function llamar(name: string, args: Record<string, unknown>) {
  console.log(`\n▸ ${name}(${JSON.stringify(args)})`);
  const result = (await rpc("tools/call", { name, arguments: args })) as {
    content?: { type: string; text?: string }[];
    structuredContent?: unknown;
  };
  for (const block of result.content ?? []) {
    if (block.type === "text") console.log(String(block.text).slice(0, 400));
  }
}

await llamar("inbox_summary", {});
await llamar("search_house", { term: "Roble" });
await llamar("search_resident", { term: "Marisol" });
await llamar("search_resident", { term: "nadie-con-ese-nombre" });
await llamar("list_new_messages", {});
await llamar("create_incident", {
  title: "Revisar fuga reportada en Manzana 3",
  detail: "Tercera vez que se reporta este mes.",
  priority: "high",
  category: "maintenance",
});
await llamar("list_incidents", { status: "pending" });
await llamar("list_visits", {});

console.log("\nListo. Lo que acabas de ver es exactamente lo que ve Claude Code.");
