import type { NextConfig } from "next";
import { fileURLToPath } from "node:url";
import { dirname } from "node:path";

const nextConfig: NextConfig = {
  // Sin esto, Turbopack sube buscando lock files hasta encontrar uno fuera del
  // repo y avisa en cada build. La raíz es esta carpeta y punto.
  turbopack: { root: dirname(fileURLToPath(import.meta.url)) },

  // Encabezados de seguridad. No cuestan nada y son lo primero que revisa
  // cualquier auditoría antes de firmar un contrato.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-Frame-Options", value: "DENY" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
          {
            key: "Strict-Transport-Security",
            value: "max-age=31536000; includeSubDomains",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
