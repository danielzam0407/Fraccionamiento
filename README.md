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
cp .env.example .env
npm install
npm run start:dev
```

API disponible en `http://localhost:3000`.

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
