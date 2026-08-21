import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import {
  ClerkProvider,
  Show,
  SignInButton,
  UserButton,
  OrganizationSwitcher,
} from "@clerk/nextjs";
import Link from "next/link";
import { ConvexProvider } from "@/components/convex-provider";
import { WorkspaceBoot } from "@/components/workspace-boot";
import { BRAND } from "@/lib/brand";
import "./globals.css";

const geistSans = Geist({ variable: "--font-geist-sans", subsets: ["latin"] });
const geistMono = Geist_Mono({ variable: "--font-geist-mono", subsets: ["latin"] });

export const metadata: Metadata = {
  title: {
    default: `${BRAND.name} · ${BRAND.tagline}`,
    template: `%s · ${BRAND.name}`,
  },
  description: BRAND.description,
};

const LINKS = [
  { href: "/bandeja", label: "Bandeja" },
  { href: "/chat", label: "Asistente" },
  { href: "/visitas", label: "Visitas" },
  { href: "/incidentes", label: "Incidentes" },
  { href: "/ajustes", label: "Ajustes" },
];

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <ClerkProvider>
      <html
        lang="es-MX"
        className={`${geistSans.variable} ${geistMono.variable} h-full`}
      >
        <body className="flex min-h-full flex-col">
          <ConvexProvider>
            {/* Crea el espacio de trabajo la primera vez, sin que nadie tenga
                que "darse de alta" en ningún lado. */}
            <WorkspaceBoot />

            <header className="sticky top-0 z-10 border-b border-line bg-canvas/85 backdrop-blur">
              <div className="mx-auto flex max-w-6xl items-center gap-2 px-4 py-3 sm:px-6">
                <Link
                  href="/"
                  className="mr-2 flex items-center gap-2 font-semibold tracking-tight"
                >
                  <span
                    aria-hidden
                    className="grid size-6 place-items-center rounded-md bg-accent text-[11px] font-bold text-accent-ink"
                  >
                    P
                  </span>
                  {BRAND.name}
                </Link>

                <Show when="signed-in">
                  <nav
                    aria-label="Secciones"
                    className="flex items-center gap-1 overflow-x-auto text-sm"
                  >
                    {LINKS.map((link) => (
                      <Link
                        key={link.href}
                        href={link.href}
                        className="whitespace-nowrap rounded-lg px-2.5 py-1.5 text-muted transition hover:bg-surface-2 hover:text-ink"
                      >
                        {link.label}
                      </Link>
                    ))}
                  </nav>
                </Show>

                <div className="ml-auto flex items-center gap-3">
                  <Show when="signed-out">
                    <SignInButton mode="modal">
                      <button className="rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-accent-ink">
                        Entrar
                      </button>
                    </SignInButton>
                  </Show>
                  <Show when="signed-in">
                    {/* El selector de organización es lo que hace que esto sea
                        multi-inquilino de verdad: cada fraccionamiento es un
                        espacio aparte, con sus residentes y su presupuesto. */}
                    <OrganizationSwitcher
                      hidePersonal={false}
                      afterSelectOrganizationUrl="/bandeja"
                      afterSelectPersonalUrl="/bandeja"
                    />
                    <UserButton />
                  </Show>
                </div>
              </div>
            </header>

            <main className="mx-auto w-full max-w-6xl flex-1 px-4 py-8 sm:px-6">
              {children}
            </main>

            <footer className="border-t border-line">
              <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-between gap-2 px-4 py-4 text-xs text-muted sm:px-6">
                <span>
                  {BRAND.name} — {BRAND.tagline.toLowerCase()}
                </span>
                <span>Hecho en {BRAND.company}</span>
              </div>
            </footer>
          </ConvexProvider>
        </body>
      </html>
    </ClerkProvider>
  );
}
