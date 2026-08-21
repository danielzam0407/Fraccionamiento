@AGENTS.md

# Portón

Bandeja de residentes, agenda de visitas conectada a un calendario e
incidentes, con un asistente de Gemini que los opera **con las mismas
herramientas que una persona**, publicadas por MCP para que cualquier otro
agente pueda hacer lo mismo.

Next 16 · Convex 1.44 · Clerk 7 · API de Gemini por `fetch`. Multi-inquilino
desde la primera fila de la base — un inquilino es un fraccionamiento.

Este repo nació como una copia del patrón de `taller-hailo` (el proyecto de
Semana 1 del onboarding de HAILO), reescrito para el negocio de un
fraccionamiento privado en vez de atención a clientes genérica. Donde algo se
parece a taller-hailo es a propósito: es infraestructura que no sabe de qué
negocio se trata.

---

## Las tres reglas que no se negocian

**1. Ninguna función de Convex corre sin credencial.** No hay ni una `query` ni
una `mutation` suelta: todas pasan por un envoltorio de
[`convex/lib/principal.ts`](convex/lib/principal.ts) —`sessionQuery`,
`sessionMutation`, `serviceQuery`, `serviceMutation`— o son `internal*`. El
deployment de Convex es público: quien sepa su URL puede llamarlo sin pasar
jamás por Next. `proxy.ts` manda al login, que es comodidad; la seguridad vive
dentro de la función.

**2. Toda fila lleva `orgId` y todo índice empieza por `orgId`.** Es el
fraccionamiento. Si un índice no arranca ahí, alguien lo va a usar sin filtrar y
va a enseñarle a un fraccionamiento los datos de otro. Cuando leas un
documento por id, compara `doc.orgId !== ctx.principal.orgId` antes de
tocarlo: los ids de Convex viajan al navegador, no son secretos.

**3. Una herramienta se escribe una vez.** Vive en
[`lib/tools.ts`](lib/tools.ts) y de ahí la toman los dos agentes. Si te
descubres editando un route handler para "registrar" una herramienta, te saliste
del camino.

---

## Convenciones

- **Código en inglés; interfaz y comentarios en español.** Tablas, campos y
  funciones en inglés (`residents`, `scheduledStart`). Todo lo que lee una
  persona, en español claro y de usted.
- **Los comentarios explican por qué, no qué.** Si el comentario repite la línea
  de abajo, bórralo. Los que valen son los que cuentan qué se rompió antes.
- **Nada de `any`.** Y ningún color suelto en las clases: los tokens de
  [`app/globals.css`](app/globals.css) (`bg-surface`, `text-muted`,
  `border-line`).
- **Secretos en `.env.local` y en el entorno de Convex.** Nunca en el repo, el
  chat, ni una captura.
- Componentes de servidor por default; `"use client"` lo más abajo posible.

## Cosas que no están en la memoria de ningún modelo

- **Next 16**: el archivo es `proxy.ts`, no `middleware.ts`, y corre en Node.
  Lee `node_modules/next/dist/docs/` antes de escribir, como pide `AGENTS.md`.
- **Clerk 7 (Core 3)**: `<SignedIn>`, `<SignedOut>` y `<Protect>` ya no existen.
  Siguen exportados pero lanzan en runtime, así que TypeScript no te salva. Usa
  `<Show when="signed-in">` / `<Show when="signed-out">` (componente de
  servidor).
- **Zod 4**: es `z.toJSONSchema(schema)`, y hay que borrarle el `$schema` antes
  de mandárselo a la API de Gemini, que además quiere los `type` en
  **mayúsculas** (`"OBJECT"`, `"STRING"`) y no en minúsculas como JSON Schema.
  La conversión completa vive en `toGeminiSchema()`, dentro de
  [`lib/tools.ts`](lib/tools.ts).
- **El runtime de Convex no es Node.** No hay `node:crypto`: se usa
  `crypto.subtle` (ver [`convex/lib/signature.ts`](convex/lib/signature.ts)). Y
  las mutations son deterministas, así que la aleatoriedad va en una `action`
  — por eso `visits.schedule` deriva el código de acceso del propio `_id` del
  documento en vez de generar bytes al azar dentro de una mutation.
- **Gemini no tiene un `tool_use_id` como Anthropic.** Las llamadas a función se
  emparejan con su resultado por orden y por `name` dentro del mismo turno, no
  por un identificador. Es la razón por la que `app/api/agente/route.ts` manda
  todos los `functionResponse` de un turno juntos, en el mismo orden en que
  llegaron los `functionCall`.

---

## El mapa

```
convex/lib/principal.ts   LAS GUARDAS. Todo entra por aquí.
convex/lib/llm.ts         el cliente de Gemini por fetch, usado por los dos lados
convex/lib/calendar.ts    el enlace "Agregar a Google Calendar", sin OAuth
convex/schema.ts          workspaces · apiKeys · houses · residents · messages
                          visits · incidents · chatMessages · webhookEvents
                          rateLimits · usage · usageRollups · auditLog
convex/http.ts             el webhook: firma, ventana de tiempo, idempotencia, 200
convex/classify.ts         el clasificador, programado y con reintentos
convex/lib/triage.ts       el plan B por reglas, para cuando el modelo no está
lib/tools.ts               LAS HERRAMIENTAS, definidas una sola vez
app/api/mcp/                las publica por MCP        → agentes de fuera
app/api/agente/             las ejecuta con streaming  → el agente de la app
app/(privado)/visitas/      la agenda conectada a un calendario
app/(privado)/ajustes/      presupuesto, llaves, webhook y bitácora
```

**Por qué el webhook vive en Convex y el agente en Next.** El webhook necesita
contestar en milisegundos y programar trabajo en segundo plano: eso es
exactamente lo que Convex hace bien, y el `scheduler` le da reintentos de
verdad. El agente necesita streaming token por token: eso lo hace Next. Cada
cosa donde le toca; no es gusto, es latencia.

**Por qué `convex/lib/llm.ts` es un solo archivo para los dos lados, a
diferencia de taller-hailo.** taller-hailo usaba el SDK oficial de Anthropic en
Next (streaming y reintentos ya resueltos) y un cliente a mano por `fetch` en
Convex (porque su runtime no tiene las dependencias de Node que pide el SDK).
Con Gemini no existe esa ventaja del SDK oficial sobre leer Server-Sent Events
a mano, así que hay un solo cliente y ninguno de los dos lados mantiene su
propia copia.

### Qué pasa cuando el modelo no está

Sin cupo, con la llave mal, con la API caída o con el presupuesto agotado, la
bandeja **no se queda sin triage**: entra `convex/lib/triage.ts`, una lista de
palabras que decide categoría y respuesta sugerida sin llamar a nadie.

Tres reglas de ese respaldo, y ninguna es negociable:

1. **Se marca.** Queda `classifiedBy: "rules"` y la bandeja lo enseña como «por
   reglas». Nunca se hace pasar por trabajo del modelo.
2. **Se dice por qué.** El error del modelo se guarda en `classifyError` y se ve
   junto al mensaje. Esconderlo hace que nadie lo arregle.
3. **No se pone digno.** La confianza tiene tope 0.75 y baja sola cuando dos
   categorías compiten, así que lo ambiguo se queda en `new` esperando a una
   persona. Y las respuestas sugeridas nunca traen monto de cuota, horario de
   visita ni código de acceso: hay una prueba que lo revisa.

### El patrón del handler publicado dos veces

Un handler se escribe una vez y se exporta dos, con guardas distintas:

```ts
const scheduleSpec = { args: {...}, handler: async (ctx, args) => {...} };

export const schedule = sessionMutation(scheduleSpec);                         // el navegador
export const scheduleForService = serviceMutation({                           // el agente
  ...scheduleSpec,
  scope: "visits:write",
});
```

Escribir dos handlers «porque el agente necesita algo distinto» es como empiezan
los huecos: la copia del agente se queda sin el filtro que sí tiene la del
navegador.

---

## Recetas

### Agregar una herramienta

1. Si hace falta, escribe primero la `query`/`mutation` en `convex/`, con su
   guarda de sesión **y** su gemela de servicio con `scope`.
2. Agrega un `defineTool({...})` a `TOOLS` en `lib/tools.ts`. Nada más.
3. La `description` es el prompt de la herramienta: escribe **cuándo** usarla,
   no qué hace. Cada campo lleva `.describe()` con el criterio o un ejemplo.
   Hay una prueba que se pone brava si falta.
4. El caso vacío devuelve texto útil («No hay visitas agendadas») y qué hacer
   después. Nunca `[]`: un arreglo vacío invita a inventar.
5. Marca `readOnly` bien: el cliente MCP se lo enseña a la persona antes de
   aprobar.
6. Claude Code toma el catálogo al conectarse: reinicia la sesión para verlo.

### Agregar una tabla

1. Ponle `orgId` y arranca sus índices con `orgId`.
2. `bunx convex codegen` y **commitea `convex/_generated/`** (sí se versiona:
   así CI compila sin un deployment y un clon nuevo no arranca en rojo).
3. Escribe la prueba de aislamiento antes que la pantalla. Está en
   [`tests/aislamiento.test.ts`](tests/aislamiento.test.ts) y es la que importa.

### Antes de abrir un PR

```bash
bun run verificar      # lint + tipos + pruebas
bun run build
```

Y la liga de vista previa de Vercel en la descripción. Sin eso no se enseña.

---

## Comandos

```bash
bunx convex dev        # el backend, en otra terminal (obligatorio)
bun run dev            # Next en localhost:3000
bun run verificar      # lint + typecheck + pruebas
bun run probar-mcp     # habla MCP por HTTP como un agente externo
```

---

## Dónde se atora todo el mundo

- **«No auth provider found matching the given token… `app_id=convex`».** A la
  plantilla JWT le falta el claim `"aud": "convex"`. Convex compara la audiencia
  del token contra el `applicationID` de `convex/auth.config.ts`; el emisor
  puede estar perfecto y aun así rebota. Es el claim que se olvida cuando la
  plantilla se arma a mano en vez de usar la prearmada de Convex.
- **«No hay sesión» al cargar cualquier pantalla.** Falta
  `CLERK_JWT_ISSUER_DOMAIN` en el entorno de **Convex** (no en `.env.local`), o
  la plantilla JWT de Clerk no se llama exactamente `convex`.
- **Todo el equipo ve fraccionamientos distintos y parece que se perdieron los
  datos.** A la plantilla JWT `convex` le falta el claim `org_id`. Sin él, cada
  quien cae en su espacio personal. Ver [SETUP.md](SETUP.md).
- **El webhook contesta 401 con la firma "correcta".** Se firma
  `timestamp.cuerpo`, no solo el cuerpo; y sobre el texto crudo, porque
  `JSON.stringify(JSON.parse(x))` no siempre es `x`.
- **El agente contesta 402.** Se acabó el presupuesto del mes. Ajustes → tope de
  gasto. Es una función, no una falla.
- **Los mensajes salen marcados «por reglas».** El modelo no está contestando.
  Ajustes → tarjeta de Gemini te dice si es cupo agotado, llave mala o la API
  caída. La bandeja sigue clasificando mientras tanto, con menos puntería.
- **`RESOURCE_EXHAUSTED` en los registros.** Es el 429 de Gemini: se topó el
  límite del tier gratuito para ese modelo. No es un bug ni requiere tarjeta —
  espera al reset o activa facturación en aistudio.google.com.

## Lo que falta para operar varios fraccionamientos grandes

Está en [OPERACION.md](OPERACION.md), sección final, para poder decirlo de
frente en una junta: OAuth de MCP, sincronización real de calendario, Sentry,
borrado real de datos y pagos de cuota.
