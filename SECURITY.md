# Seguridad

Qué se protege, de qué, y qué todavía no. Está escrito para poder contestar las
preguntas de una mesa directiva sin improvisar.

---

## El modelo mental

El deployment de Convex es **público**: cualquiera que sepa su URL puede llamarlo
sin pasar por Next. Por eso la frontera no está en el middleware ni en el
frontend, sino **dentro de cada función de la base**.

Hay exactamente tres maneras de que una función corra, y ninguna más:

| Guarda | Quién la usa | Qué demuestra |
| --- | --- | --- |
| `sessionQuery` / `sessionMutation` / `sessionAction` | el navegador | un JWT de Clerk que Convex verifica contra el emisor |
| `serviceQuery` / `serviceMutation` | el servidor de Next | el `SERVICE_TOKEN` compartido, más de quién es el encargo |
| `internal*` | otra función de Convex | no se puede llamar desde afuera, punto |

El `orgId` **nunca** viene del cliente: sale del JWT (`org_id`) o lo pone el
servidor de Next, que a su vez lo sacó de la llave de API autenticada. Un
`orgId` es un fraccionamiento.

## Los controles, uno por uno

**Aislamiento entre fraccionamientos.** Toda fila lleva `orgId`; todo índice
empieza por `orgId`; toda lectura por id compara el `orgId` del documento
contra el del principal. Verificado en `tests/aislamiento.test.ts` y
`tests/visitas.test.ts`, que intentan cruzar la frontera de varias maneras
distintas — incluida agendar una visita en la casa de otro fraccionamiento.

**Llaves de API.** Se guarda el SHA-256, nunca el secreto. Una copia de la base
no sirve para entrar. Llevan permisos por recurso (`visits:write`,
`incidents:read`…), fecha de último uso y revocación inmediata. El permiso se
revisa en dos capas: en el registro de herramientas de Next y otra vez dentro de
la función de Convex.

**Códigos de acceso de visita.** El código que valida un guardia en caseta se
deriva del propio id del documento, único por construcción — no es un número
corto adivinable, y no se guarda ningún secreto extra para generarlo. Una
visita solo se puede dar de entrada una vez con estado `authorized`; darla de
entrada de nuevo o cancelarla después de que ya entró se rechaza explícitamente
(ver `convex/visits.ts`).

**Comparación en tiempo constante.** Los tokens y las firmas se comparan sin
rendirse en el primer byte distinto. Un `===` normal, medido mil veces, revela el
secreto carácter por carácter.

**Webhooks.** HMAC-SHA256 sobre `timestamp.cuerpo`, verificado con `crypto.subtle`
sobre el texto crudo. La hora va **dentro** de lo firmado y se rechaza lo que
traiga más de cinco minutos: sin eso, quien vio pasar una petición válida la
puede reenviar mañana y la firma sigue siendo buena.

**Secretos de firma que no se guardan.** El secreto de cada fraccionamiento se
deriva de `WEBHOOK_MASTER_KEY` y de su ruta pública. La base de datos no tiene
copia de ninguno.

**Respuestas iguales para todos los rechazos.** Llave inventada, revocada,
vencida, ruta que no existe: 401 con el mismo texto. El motivo queda en los
registros. Distinguirlos le dice a quien toca puertas cuáles existen.

**Topes.** Cubeta de fichas por fraccionamiento y por actor, en una mutation
transaccional —dos peticiones simultáneas no pueden gastar la misma ficha— y tope
de gasto mensual revisado antes de cada llamada al modelo.

**Bitácora.** Cada cambio deja su entrada en la misma transacción, incluidas
las autorizaciones y check-ins de visitas. No hay función para borrar una.

**Encabezados.** `nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`,
`Permissions-Policy` y HSTS, en `next.config.ts`.

**Nada de secretos en el navegador.** El único valor público es
`NEXT_PUBLIC_CONVEX_URL` y la llave publicable de Clerk, que son públicos por
diseño. El enlace "Agregar a Google Calendar" tampoco lleva secretos: es una
URL pública de plantilla, sin OAuth ni token de por medio.

## Lo que todavía no está

- **MCP se autentica con llaves de API, no con OAuth.** Alcanza para un
  fraccionamiento que corre su propio agente (una caseta automatizada, por
  ejemplo). Para publicarlo a terceros hace falta OAuth; Clerk lo soporta para
  servidores MCP y ese es el siguiente paso.
- **`SERVICE_TOKEN` es un secreto compartido de larga vida.** Lo correcto a
  escala es que Next firme un JWT de servicio de vida corta. Mientras tanto:
  distinto por entorno y rotado con el despliegue.
- **No hay bloqueo por intentos fallidos** en el endpoint MCP más allá de la
  cubeta de fichas, ni en `check_in_visit` contra probar códigos al azar —
  mitigado porque el código no es corto ni predecible, pero no hay un límite
  dedicado todavía.
- **Sin borrado real de datos.** Los mensajes se archivan, no se borran. Falta
  el flujo de borrado que pide la ley de protección de datos cuando un
  residente lo solicita.
- **Sin sincronización real de calendario.** El enlace "Agregar a Google
  Calendar" es de un solo sentido: si se cancela una visita, el evento ya
  agregado al calendario de alguien no se actualiza solo. Sincronización
  bidireccional por OAuth queda anotada en OPERACION.md.
- **Sin monitoreo externo.** Los registros salen en JSON con `requestId` y
  `orgId`, listos para Sentry o Axiom, pero engancharlos está pendiente.

## Si algo se rompe

Un secreto que se escapa se rota **el mismo día** y se avisa (ver
[OPERACION.md](OPERACION.md)). Si aparece una fuga entre fraccionamientos:
cortar acceso, revisar `auditLog` filtrada por `orgId` para saber qué se vio,
avisar. En ese orden.
