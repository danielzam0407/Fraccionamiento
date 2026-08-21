# Portón

**El portón que un agente puede operar.**

Entran mensajes de residentes por WhatsApp, correo y web. Se clasifican solos
con el modelo barato. Un asistente busca al residente, contesta lo que sabe
contestar, agenda visitas conectadas a un calendario y abre un incidente con lo
que no. Y las mismas herramientas que usa él quedan publicadas por MCP, con
permisos y tope de gasto, para que el sistema del fraccionamiento opere con las
mismas reglas.

Next 16 · Convex · Clerk · API de Gemini · MCP sobre HTTP.

---

## Por qué existe

Este repo replica, para el negocio de un fraccionamiento privado, el patrón del
proyecto de Semana 1 del onboarding de HAILO (`taller-hailo`): **una sola
definición de herramientas que sirve al agente de la app y, por MCP, a
cualquier agente de fuera, con permisos por llave y tope de gasto por
fraccionamiento.** `schedule_visit` se escribe una vez y de inmediato la puede
llamar el chat de la app, Claude Code en una terminal y, mañana, la caseta
automatizada de un fraccionamiento — cada uno con los permisos que le tocan y
todos contra el mismo presupuesto.

## Lo que trae

| | |
| --- | --- |
| **Multi-inquilino real** | Cada organización de Clerk es un fraccionamiento aparte. Toda fila lleva `orgId`, todo índice empieza por `orgId`, y **cada función de la base exige credencial**: sesión de Clerk o token de servicio. Hay pruebas que lo demuestran. |
| **Agenda de visitas conectada a un calendario** | Cada visita agendada trae un código de acceso de un solo uso y un enlace de un clic para agregarla a Google Calendar — sin OAuth, sin llaves de por medio. |
| **Sin depender de un saldo prepago** | El modelo es Gemini, con tier gratuito real: si se topa el límite del día, se resetea solo. No es una cuenta que se queda en ceros y deja de funcionar hasta que alguien cargue crédito. |
| **Llaves de API con permisos** | Se generan y revocan desde la app. Solo se guarda su hash. Una llave de lectura no puede autorizar una visita. |
| **Tope de gasto que se respeta solo** | Presupuesto mensual por fraccionamiento, revisado antes de cada llamada al modelo, con aviso al 80% y frenado al 100%. |
| **Webhook como debe ser** | Firma HMAC sobre `timestamp.cuerpo`, ventana de cinco minutos, idempotencia transaccional y respuesta en milisegundos: clasificar ocurre después, programado y con reintentos. |
| **Secretos que no se guardan** | El secreto de firma de cada fraccionamiento se **deriva** de una llave maestra; la base no tiene copia de ninguno. Rotarlo es cambiar la ruta. |
| **Sigue de pie sin el modelo** | Si Gemini se cae o se agota el presupuesto, la bandeja clasifica con reglas en vez de quedarse a ciegas — marcado como «por reglas», con el motivo a la vista y sin inventar montos ni horarios. |
| **Bitácora** | Quién hizo qué, escrito en la misma transacción que el cambio. Sin función para borrarla. |
| **Costo a la vista** | Tokens y pesos por turno, en la pantalla donde se gastan. |
| **Se verifica** | Pruebas contra un backend de Convex real en memoria, más lint, tipos y build en CI. |

## Las pantallas

| Pantalla | Qué hace |
| --- | --- |
| `/` | Qué falta atender, quién llega hoy y cuánto llevas gastado. |
| `/bandeja` | Los mensajes de residentes que entran, clasificados solos. Se contestan o se archivan. |
| `/chat` | El asistente, con la traza de qué herramienta usó y cuánto costó el turno. |
| `/visitas` | La agenda: quién llega, su código de acceso y su enlace de Google Calendar. |
| `/incidentes` | Mantenimiento, seguridad y quejas, marcados con quién los abrió. |
| `/ajustes` | Presupuesto, modelos, llaves de API, webhook y bitácora. |

## Arrancar

Convex, Clerk y Gemini se dan de alta **sin tarjeta**. Los pasos exactos, en
**[SETUP.md](SETUP.md)**.

```bash
cp .env.example .env.local
bunx convex dev      # terminal 1 — backend
bun run dev          # terminal 2 — app
```

## Conectarle tu propio agente

1. Entra a **Ajustes → Llaves de API**, genera una y cópiala.
2. Ponla en `.env.local` como `PORTON_API_KEY`.
3. Corre `claude` en la raíz del repo: `.mcp.json` ya apunta al endpoint.

Sin navegador, para ver la plomería sola:

```bash
bun run probar-mcp
```

## Documentación

- **[CLAUDE.md](CLAUDE.md)** — cómo está armado y cómo se le agregan cosas.
- **[SETUP.md](SETUP.md)** — de cero a corriendo.
- **[OPERACION.md](OPERACION.md)** — desplegar, rotar llaves y qué hacer cuando algo falla.
- **[SECURITY.md](SECURITY.md)** — qué se protege, de qué, y qué no.
- **[docs/PRD.md](docs/PRD.md)** — la visión de producto original: panorama
  competitivo, roadmap de negocio y las fases del módulo de IA. Esta versión
  resuelve la bandeja, la agenda de visitas y los incidentes; pagos de cuota y
  reconocimiento de placas siguen anotados ahí como lo que sigue.

---

Nace como una adaptación del patrón de `taller-hailo` (Semana 1 del onboarding
de HAILO) al negocio de un fraccionamiento privado.
