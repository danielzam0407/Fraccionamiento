"use client";

import { useEffect } from "react";
import { useConvexAuth, useQuery, useMutation } from "convex/react";
import { api } from "@/convex/_generated/api";

/**
 * Crea el espacio de trabajo la primera vez que alguien entra.
 *
 * No pinta nada. Existe porque un producto no debería pedirle a nadie que "dé
 * de alta su fraccionamiento" en una pantalla aparte: se registra, entra, y ya
 * hay dónde trabajar.
 *
 * Dos detalles que importan:
 *
 *   · Espera a `isAuthenticated`. Sin eso, la primera consulta sale antes de que
 *     el token de Clerk llegue a Convex y rebota con "no hay sesión" —el error
 *     más común de este stack, y el más confuso, porque se arregla solo al
 *     recargar.
 *   · Al cambiar de organización, `workspace` vuelve a ser `null` y esto crea el
 *     espacio de la organización nueva. El mismo código sirve para las dos cosas.
 */
export function WorkspaceBoot() {
  const { isAuthenticated } = useConvexAuth();
  const workspace = useQuery(api.workspaces.get, isAuthenticated ? {} : "skip");
  const ensure = useMutation(api.workspaces.ensure);

  useEffect(() => {
    if (!isAuthenticated) return;
    if (workspace !== null) return;
    void ensure({});
  }, [isAuthenticated, workspace, ensure]);

  return null;
}
