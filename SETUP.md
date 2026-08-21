# De cero a corriendo

Resultó más fácil de lo que parecía: **Convex, Clerk y Gemini se dan de alta
sin tarjeta.** A diferencia de una llave de Anthropic —que exige cargar saldo
antes de que el agente conteste una sola vez—, la de Gemini funciona en el
tier gratuito desde el primer minuto.

Hay **dos entornos** y confundirlos es lo que más tiempo cuesta aquí:

| Dónde | Qué corre ahí | Cómo se configura |
| --- | --- | --- |
| Next | la app, el agente del chat, el endpoint MCP | `.env.local` |
| Convex | la base, el webhook, el clasificador | `bunx convex env set …` |

---

## 1. Convex — sin cuenta

```bash
bunx convex dev
```

Levanta un deployment **local y anónimo** (nada sale de tu máquina), escribe
`NEXT_PUBLIC_CONVEX_URL` en `.env.local` y genera `convex/_generated/`. Déjalo
corriendo: es el backend.

## 2. Clerk — sin cuenta

```bash
npx clerk@latest init
```

No pide cuenta ni login, es no interactivo, crea una aplicación de desarrollo y
escribe `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` y `CLERK_SECRET_KEY` en tu
`.env.local`. Después la puedes reclamar desde dashboard.clerk.com.

> Ojo: también escribe un `.claude/` con *agent skills* y una lista de permisos
> que tú no pediste. Corren con permisos de agente en las sesiones siguientes,
> así que revísalos o bórralos.

### La plantilla JWT, que es donde se atora todo el mundo

En el panel de Clerk: **JWT Templates → New template**, y si aparece la plantilla
prearmada de **Convex**, úsala. Se tiene que llamar **exactamente** `convex`, y
sus claims tienen que ser estos cuatro:

```json
{
  "aud": "convex",
  "org_id": "{{org.id}}",
  "org_role": "{{org.role}}",
  "org_slug": "{{org.slug}}"
}
```

Copia su **Issuer** y ponlo en el entorno de Convex (paso 4).

Los dos claims que duelen si faltan:

- **Sin `aud`**, Convex rechaza el token con «No auth provider found matching the
  given token… `OIDC(domain=…, app_id=convex)`». Es la audiencia: el
  `applicationID` de `convex/auth.config.ts` es `convex`, y el token tiene que
  decir lo mismo. Si armaste la plantilla a mano en vez de usar la de Convex, es
  el que se te va a olvidar.
- **Sin `org_id`**, cada quien cae en su espacio personal y la administración ve
  bases distintas: parece que se perdieron los datos, pero están en otro
  espacio.

Y en **Organizations**, préndelas. Es lo que convierte esto de una app para una
persona en una para operar varios fraccionamientos, uno por organización.

## 3. Gemini — gratis, sin tarjeta

Saca una llave en [aistudio.google.com/apikey](https://aistudio.google.com/apikey).
No pide método de pago: el tier gratuito alcanza para desarrollar y hacer una
demo completa. Va en los dos lados: en `.env.local` la usa el asistente del
chat, y en el entorno de Convex la usa el clasificador.

Si algún día el volumen real supera el tier gratuito, activar facturación en el
mismo panel sube el límite — no cambia una sola línea de código, porque el
límite se revisa en la respuesta de la API, no en un flag local.

## 4. Los secretos, cada uno en su lugar

Genera los dos valores aleatorios:

```bash
node -e "console.log('SERVICE_TOKEN='+require('crypto').randomBytes(32).toString('hex'));console.log('WEBHOOK_MASTER_KEY='+require('crypto').randomBytes(32).toString('hex'))"
```

En `.env.local`: `SERVICE_TOKEN` (y las llaves de los pasos 1–3).

En Convex, los cuatro:

```bash
bunx convex env set CLERK_JWT_ISSUER_DOMAIN "https://tu-app.clerk.accounts.dev"
bunx convex env set SERVICE_TOKEN            "<el mismo de .env.local>"
bunx convex env set WEBHOOK_MASTER_KEY       "<el otro que generaste>"
bunx convex env set GEMINI_API_KEY           "AIza..."
```

`SERVICE_TOKEN` tiene que ser **idéntico** en los dos lados: es como Next le
demuestra a Convex que es él quien llama cuando opera en nombre de una llave de
API. Si no coinciden, MCP contesta 401 y el chat funciona igual — un síntoma que
despista.

## 5. Correrlo

```bash
bunx convex dev
```

```bash
bun run dev
```

<http://localhost:3000> → **Entrar** → **Bandeja** → «Datos de ejemplo».

---

## Qué probar, en este orden

1. **Que la sesión se valida en el servidor.** Sin haber entrado, escribe
   `localhost:3000/bandeja` a mano. Te manda al login.
2. **Que la base también se defiende.** Es lo que hace que esto sea vendible:
   ```bash
   bun run test
   ```
   Las pruebas de `tests/aislamiento.test.ts` intentan leer y mover datos de otro
   fraccionamiento y se estrellan contra la guarda, no contra la interfaz.
3. **Que el webhook es el camino real.** En `/bandeja`, «Simular mensaje» firma
   un evento y lo manda a Convex. Entra, se clasifica solo y aparece sin
   recargar.
4. **Que Convex es reactivo.** Ten `/bandeja` abierta en dos pestañas mientras
   haces lo anterior. Aparece en las dos.
5. **Que el asistente usa herramientas.** En `/chat`: «¿quién vive en Privada
   Roble 12?». Debajo de la respuesta sale qué herramienta usó y cuánto costó.
6. **Que agenda visitas conectadas a un calendario.** En `/chat`: «agenda una
   visita para mañana a las 5pm en Privada Roble 12 a nombre de un invitado».
   Ábrela en `/visitas` en otra pestaña: aparece sola, con su código y su enlace
   de «Agregar a Google Calendar».
7. **Que el asistente opera el negocio.** Deja `/incidentes` abierto y pide en
   `/chat`: «abre un incidente de mantenimiento por la fuga que reportó Rodrigo
   Peña». Llega solo, marcado con el nombre del agente.
8. **Que las herramientas sirven a cualquier agente.** Ajustes → genera una
   llave → ponla como `PORTON_API_KEY` → `bun run probar-mcp`. Vas a ver que sin
   llave contesta 401, que el catálogo dice cuáles leen y cuáles escriben, y que
   opera la misma base.
9. **Que los límites existen.** En Ajustes baja el tope de gasto a 0 y manda un
   mensaje en `/chat`: contesta 402 con el motivo, no con un error genérico.

## Desplegar

En [OPERACION.md](OPERACION.md): qué va en Vercel, qué va en Convex de
producción, y en qué orden.
