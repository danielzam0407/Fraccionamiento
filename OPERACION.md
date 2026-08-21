# Operación

Lo que hay que saber cuando esto ya está corriendo con datos de un
fraccionamiento de verdad.

---

## Desplegar

El orden importa: **Convex primero**. Si sale Next con un esquema que el backend
todavía no tiene, la app arranca rota.

```bash
bunx convex deploy                 # 1. backend de producción
# 2. las variables del entorno de producción de Convex:
bunx convex env set --prod CLERK_JWT_ISSUER_DOMAIN "https://tu-app.clerk.accounts.dev"
bunx convex env set --prod SERVICE_TOKEN            "<uno nuevo, no el de desarrollo>"
bunx convex env set --prod WEBHOOK_MASTER_KEY       "<uno nuevo, no el de desarrollo>"
bunx convex env set --prod GEMINI_API_KEY           "AIza..."
```

En Vercel, las variables del proyecto: `NEXT_PUBLIC_CONVEX_URL` (la de
producción), las dos de Clerk, `GEMINI_API_KEY` y `SERVICE_TOKEN` — este
último **el mismo** que acabas de poner en Convex de producción.

Cada PR trae su vista previa. Regla de la casa: nada se enseña sin su liga.

> Las vistas previas de Vercel apuntan al Convex de **desarrollo**, no al de
> producción. Es lo que quieres —probar sin tocar datos de un fraccionamiento
> real— pero conviene decirlo antes de una demo, no durante.

## Rotar secretos

| Qué | Cómo | Qué se rompe |
| --- | --- | --- |
| Una llave de API | Ajustes → Revocar, y genera otra | Solo el agente que la usaba |
| El webhook de un fraccionamiento | Ajustes → Rotar | Ese webhook, hasta que el proveedor tenga la URL nueva |
| `SERVICE_TOKEN` | Cámbialo en Convex y en Vercel **en el mismo despliegue** | MCP y el simulador, mientras no coincidan |
| `WEBHOOK_MASTER_KEY` | Último recurso | **Todos** los webhooks de todos los fraccionamientos. Hay que rotar y volver a dar de alta cada uno |
| `GEMINI_API_KEY` | Consola de Google AI Studio, y cámbiala en los dos entornos | El asistente y el clasificador |

Si un secreto se te escapa —a un chat, a una captura, a un log— se rota **el
mismo día** y se avisa. No se espera al lunes.

## Cuando algo falla

### «El asistente no contesta»

1. Ajustes → ¿el presupuesto está agotado? Es la causa número uno y no es una
   falla: es el tope haciendo su trabajo. Súbelo o espera al corte.
2. ¿Contesta 429? Puede ser la cubeta de fichas propia (diez de golpe, seis por
   minuto por persona; se ajusta en `app/api/agente/route.ts`) o el cupo
   gratuito de Gemini para ese modelo — Ajustes → tarjeta de Gemini lo
   distingue.
3. Busca el `requestId` en los registros. Cada respuesta lo devuelve en el
   encabezado `x-request-id`, y cada línea de log lo trae junto con el `orgId`.

### «Entraron mensajes duplicados»

No deberían: `messages.receiveOnce` guarda el `eventId` en la misma transacción.
Si pasó, el proveedor está mandando `eventId` distinto para el mismo evento —es
lo primero que hay que verificar con él, y se ve en la tabla `webhookEvents`.

### «El webhook contesta 401»

En orden de probabilidad:

1. El proveedor no está mandando `x-timestamp`, o lo manda en segundos y no en
   milisegundos.
2. Está firmando solo el cuerpo. Se firma `timestamp.cuerpo`.
3. Está firmando el JSON re-serializado. Se firma el texto crudo.
4. Le dieron una URL de un fraccionamiento rotado.

Los registros de Convex traen el motivo exacto; la respuesta hacia afuera nunca
lo dice, a propósito.

### «Los mensajes salen marcados “por reglas”»

El modelo no está contestando y entró el triage de respaldo. **Ajustes → tarjeta
de Gemini** dice cuál de las tres es:

| Lo que dice | Qué pasó | Qué hacer |
| --- | --- | --- |
| cupo agotado | se acabó el cupo gratuito de hoy | se resetea solo, o activa facturación en aistudio.google.com |
| llave invalida | Google no la reconoce | generar otra y cambiarla en los **dos** entornos |
| sin llave | falta `GEMINI_API_KEY` | ponerla en `.env.local` y en el entorno de Convex |

A diferencia de una cuenta de Anthropic sin saldo, el "cupo agotado" de Gemini
**se resetea solo** — no hace falta cargar nada para que el asistente vuelva a
contestar mañana, o al minuto siguiente según el tipo de límite.

Mientras tanto la bandeja sigue clasificando, con menos puntería y sin cobrar
nada. Lo ambiguo se queda en «sin atender» a propósito, esperando a una
persona. Cuando el modelo vuelva, los mensajes nuevos vuelven a pasar por él
solos; a los viejos se les puede dar «Volver a clasificar».

### «Un mensaje se quedó sin clasificar»

Ya casi no pasa: si el modelo falla, entran las reglas. Se queda de verdad sin
clasificar solo si el mensaje se borró a media operación. El botón «Clasificar»
lo vuelve a intentar a mano.

### «Alguien vio datos de otro fraccionamiento»

No debería poder pasar, y hay pruebas que lo cuidan. Si pasara: es un incidente
de severidad máxima. Se corta el acceso —revocar llaves, `SERVICE_TOKEN` nuevo—,
se revisa la bitácora (`auditLog`, filtrada por `orgId`) para saber qué se vio, y
se avisa. En ese orden.

### «El código de una visita no entra en caseta»

1. ¿La visita sigue en `authorized`? Si ya se canceló, ya entró o ya salió, el
   mensaje lo dice — no es un bug, es el estado real.
2. ¿Es el código correcto? Es el `_id` completo de la visita, no algo que se
   pueda abreviar a mano; por eso el flujo pensado es escanear un QR o copiar
   el enlace, no teclearlo.

## Qué revisar cada semana

- **Ajustes → Gasto por día.** Un escalón raro suele ser un bucle en el agente
  de alguien, no una semana con muchas visitas.
- **Ajustes → Llaves de API.** Las que llevan meses sin usarse se apagan. Una
  llave viva que nadie usa es una llave que nadie va a extrañar cuando se la
  roben.
- **Ajustes → Bitácora.** Que lo que hizo el agente se parezca a lo que se
  esperaba de él — sobre todo las autorizaciones y check-ins de visitas.

## Los números que trae de fábrica

| Qué | Cuánto | Dónde se cambia |
| --- | --- | --- |
| Presupuesto mensual | 25 USD | Ajustes, por fraccionamiento |
| Aviso de presupuesto | 80% | `convex/lib/budget.ts` |
| Peticiones al agente | 10 de golpe, 6/min por persona | `app/api/agente/route.ts` |
| Peticiones por MCP | 120 de golpe, 60/min por llave | `app/api/mcp/route.ts` |
| Clasificaciones a mano | 30 de golpe, 10/min | `convex/classify.ts` |
| Vueltas de herramientas por turno | 8 | `app/api/agente/route.ts` |
| Turnos que se le remandan al modelo | 40 | `convex/chat.ts` |
| Ventana del webhook | 5 minutos | `convex/lib/signature.ts` |
| Reintentos del clasificador | 3 (5 s, 25 s) | `convex/classify.ts` |
| Confianza mínima para clasificar solo | 0.6 | `convex/lib/classification.ts` |
| Confianza máxima del triage por reglas | 0.75 | `convex/lib/triage.ts` |
| Duración máxima de una visita agendada | 24 horas | `convex/visits.ts` |

## Lo que falta para operar varios fraccionamientos grandes

Está escrito para que se pueda decir de frente en una junta, no escondido:

- **MCP se autentica con llaves de API, no con OAuth.** Alcanza para un
  fraccionamiento que corre su propio agente; para publicarlo a terceros, toca
  OAuth (Clerk lo soporta para servidores MCP).
- **El calendario es de un solo sentido.** El enlace "Agregar a Google
  Calendar" no sincroniza de vuelta: cancelar o mover una visita no actualiza
  el evento que alguien ya agregó a su calendario personal. Una integración
  real por OAuth (token por fraccionamiento, refresh, escritura directa en un
  calendario compartido de la caseta) es el siguiente paso natural, y no
  necesita tocar el esquema de `visits` — solo agregar la llamada a la API de
  Calendar donde hoy se arma el enlace.
- **No hay Sentry ni PostHog.** Los registros salen en JSON con `requestId` y
  `orgId` listos para engancharse ([`lib/log.ts`](lib/log.ts)), pero engancharlos
  es trabajo que no está hecho.
- **Las bajas de datos son archivado, no borrado.** Falta el flujo de borrado
  real que pide la ley de protección de datos cuando un residente lo solicita.
- **El tope de gasto se revisa antes de cada llamada, pero se cobra después.** Un
  turno se puede pasar del tope por lo que gaste ese turno. Es a propósito:
  estimar de más hace que nadie confíe en el número.
- **No hay pagos de cuota.** El PRD original (`docs/PRD.md`, sección 3.3) lo
  contempla como post-MVP; esta versión resuelve bandeja, agenda de visitas e
  incidentes primero.
