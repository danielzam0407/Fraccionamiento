# App de Fraccionamiento Privado

Monorepo inicial (esqueleto) para la app de acceso, visitantes y pagos de un fraccionamiento privado, con módulo de IA/voz. Ver `docs/` para la especificación completa (PRD, arquitectura, roadmap).

## Estructura

```
Fraccionamiento/
├── backend/       API REST (NestJS + TypeORM + PostgreSQL)
├── mobile/        App de residentes y guardias (React Native)
├── admin-web/     Panel de administración (Next.js)
├── docs/          Especificación de producto
└── docker-compose.yml   Postgres + Redis para desarrollo local
```

## Estado de este scaffold

Este es un **punto de partida**, no una app terminada. Incluye:

- Backend: módulos de autenticación, usuarios (residente/guardia/admin), casas, visitas (QR de un solo uso) y bitácora de accesos, con entidades, servicios y endpoints funcionales sobre TypeORM.
- Mobile: navegación por rol, pantallas de login, invitar visitante, historial de accesos y escáner de guardia, consumiendo la API con datos reales (no mock).
- Admin-web: dashboard con listados de residentes, casas y guardias.

Lo que falta antes de producción real: pruebas automatizadas, manejo de errores robusto, notificaciones push reales (FCM), pasarela de pagos, módulo de IA/voz (sección 8 del PRD), y hardening de seguridad.

## Cómo correr el proyecto

### 1. Servicios de base de datos

```bash
docker compose up -d
```

Levanta PostgreSQL (puerto 5432) y Redis (puerto 6379).

### 2. Backend

```bash
cd backend
cp .env.example .env      # y completa JWT_SECRET con un valor propio (ver abajo)
npm install
npm run migration:run     # crea el esquema en la base de datos
npm run start:dev
```

API disponible en `http://localhost:3000/api`.

Genera un `JWT_SECRET` propio antes de arrancar, por ejemplo:

```bash
node -e "console.log(require('crypto').randomBytes(48).toString('base64'))"
```

#### Migraciones

El esquema se maneja con migraciones de TypeORM (`synchronize` está desactivado). Al cambiar una entidad:

```bash
npm run migration:generate -- src/migrations/NombreDelCambio
npm run migration:run
```

### 3. Panel de administración

```bash
cd admin-web
npm install
npm run dev
```

Disponible en `http://localhost:3001`.

### 4. App móvil

```bash
cd mobile
npm install
npx react-native run-ios     # o
npx react-native run-android
```

Configura la URL de la API en `mobile/src/services/api.ts`.

## Próximos pasos sugeridos

1. `npm install` en cada paquete y correr `docker compose up -d`.
2. Ejecutar el backend y probar los endpoints de `auth`, `houses`, `visits` y `access-logs` (por ejemplo con Postman/Insomnia).
3. Conectar la app móvil al backend real y probar el flujo: crear casa → registrar residente → invitar visitante → escanear QR como guardia.
4. Implementar pagos (Conekta/MercadoPago) y notificaciones push reales (FCM).
5. Arrancar el módulo de IA/voz (ver `docs/`, sección 8).
