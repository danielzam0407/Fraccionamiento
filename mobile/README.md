# Mobile — App de residentes y guardias (React Native)

Este scaffold trae la capa de código (`src/`, navegación, pantallas, servicios). Las carpetas nativas `ios/` y `android/` **no** se generan a mano — hay que crearlas con el CLI de React Native y luego copiar este `src/` encima.

## Generar el proyecto nativo

```bash
npx react-native@latest init FraccionamientoMobile --pkg-json-path ./package.json
```

O si usas Expo en su lugar (más simple para empezar, aunque `react-native-vision-camera` para el escáner del guardia requiere development build):

```bash
npx create-expo-app FraccionamientoMobile
```

Después de generar el proyecto, copia el contenido de `src/`, `App.tsx` e `index.js` de esta carpeta al proyecto generado, y ajusta `package.json` para incluir las dependencias listadas aquí.

## Dependencias clave

- `@react-navigation/native`, `@react-navigation/native-stack`, `@react-navigation/bottom-tabs`
- `@react-native-async-storage/async-storage` (guardar el JWT)
- `axios` (cliente HTTP)
- `react-native-vision-camera` + una librería de lectura de QR (p. ej. `vision-camera-code-scanner`) para la pantalla de escaneo del guardia
- `react-native-qrcode-svg` para mostrar el QR generado al residente

## Configuración

Edita `src/services/api.ts` y define la URL del backend (`http://localhost:3000/api` en desarrollo, o la IP de tu máquina si pruebas en un dispositivo físico).
