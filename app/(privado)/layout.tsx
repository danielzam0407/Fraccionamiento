import type { ReactNode } from "react";
import { auth } from "@clerk/nextjs/server";

/**
 * Todo lo que cuelga de aquí exige sesión.
 *
 * La comprobación vive en el layout de las rutas privadas y no en `proxy.ts` a
 * propósito. Clerk desaconseja lo segundo desde la versión 7 —y tiene razón—
 * porque un middleware protege *rutas que empatan con un patrón*, y basta con
 * que alguien agregue una página nueva y se le olvide el patrón para dejarla
 * abierta. Aquí no hay lista que mantener: si el archivo está adentro de
 * `(privado)/`, está protegido.
 *
 * Los paréntesis en el nombre hacen que sea un grupo de rutas: no aparece en la
 * URL. `/bandeja` sigue siendo `/bandeja`.
 *
 * Y de todos modos esto es comodidad, no seguridad: quien decide qué se puede
 * leer es cada función de Convex. Ver SECURITY.md.
 */
export default async function LayoutPrivado({
  children,
}: {
  children: ReactNode;
}) {
  await auth.protect();
  return <>{children}</>;
}
