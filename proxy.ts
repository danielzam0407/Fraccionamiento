import { clerkMiddleware } from "@clerk/nextjs/server";

/**
 * En Next 16 este archivo se llama `proxy.ts` (antes `middleware.ts`) y corre en
 * runtime de Node, no en edge.
 *
 * Lo único que hace es dejarle la sesión de Clerk disponible al resto del
 * servidor. **No protege nada**, y es a propósito: proteger por lista de rutas
 * —lo que hacía `createRouteMatcher`, hoy desaconsejado por Clerk— depende de
 * que el patrón y el enrutador de Next entiendan la URL igual, y de que nadie
 * agregue una página sin acordarse de la lista.
 *
 * Dónde sí se protege, en dos capas:
 *   · `app/(privado)/layout.tsx` — `await auth.protect()` para todo lo que
 *     cuelga de ahí. Manda al login a quien no ha entrado.
 *   · cada función de Convex — la de verdad. El deployment de Convex es
 *     público: quien sepa su URL puede llamarlo sin pasar jamás por Next.
 */
export default clerkMiddleware();

export const config = {
  matcher: [
    // Todo menos archivos estáticos e internos de Next.
    "/((?!_next|[^?]*\\.(?:html?|css|js(?!on)|jpe?g|webp|png|gif|svg|ttf|woff2?|ico|csv|docx?|xlsx?|zip|webmanifest)).*)",
    "/(api|trpc)(.*)",
  ],
};
