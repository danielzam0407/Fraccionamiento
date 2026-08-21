import type { ReactNode, ButtonHTMLAttributes } from "react";

/**
 * Las piezas que se repiten en todas las pantallas.
 *
 * No es una librería de componentes: son seis primitivas para que un botón se
 * vea igual en las seis pantallas y para que cambiar el radio de las esquinas
 * sea un archivo. En cuanto haga falta la séptima variante de algo, toca
 * plantearse shadcn/ui en serio.
 */
type Variant = "primary" | "ghost" | "danger";

const VARIANT: Record<Variant, string> = {
  primary:
    "bg-accent text-accent-ink hover:opacity-90 disabled:opacity-45 border border-transparent",
  ghost:
    "border border-line bg-surface text-ink hover:bg-surface-2 disabled:opacity-45",
  danger:
    "border border-transparent text-danger hover:bg-danger/10 disabled:opacity-45",
};

export function Button({
  variant = "ghost",
  className = "",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <button
      {...props}
      className={`inline-flex items-center justify-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition disabled:cursor-not-allowed ${VARIANT[variant]} ${className}`}
    />
  );
}

export function Card({
  children,
  className = "",
}: {
  children: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={`rounded-xl border border-line bg-surface p-5 ${className}`}
    >
      {children}
    </div>
  );
}

export function Badge({
  children,
  tone = "neutral",
}: {
  children: ReactNode;
  tone?: "neutral" | "ok" | "warn" | "danger" | "accent";
}) {
  const tones = {
    neutral: "bg-surface-2 text-muted",
    ok: "bg-ok/12 text-ok",
    warn: "bg-warn/15 text-warn",
    danger: "bg-danger/12 text-danger",
    accent: "bg-accent/12 text-accent",
  } as const;

  return (
    <span
      className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${tones[tone]}`}
    >
      {children}
    </span>
  );
}

export function PageHeader({
  title,
  children,
  actions,
}: {
  title: string;
  children?: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <header className="mb-6 flex flex-wrap items-start justify-between gap-4">
      <div className="max-w-2xl space-y-1.5">
        <h1 className="text-xl font-semibold tracking-tight">{title}</h1>
        {children && <p className="text-sm text-muted">{children}</p>}
      </div>
      {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
    </header>
  );
}

export function EmptyState({
  title,
  children,
}: {
  title: string;
  children?: ReactNode;
}) {
  return (
    <div className="rounded-xl border border-dashed border-line px-6 py-10 text-center">
      <p className="text-sm font-medium">{title}</p>
      {children && <p className="mt-1 text-sm text-muted">{children}</p>}
    </div>
  );
}

/** Un aviso de error que dice qué pasó, no "algo salió mal". */
export function ErrorNote({ children }: { children: ReactNode }) {
  return (
    <p
      role="alert"
      className="rounded-lg border border-danger/30 bg-danger/8 px-4 py-3 text-sm text-danger"
    >
      {children}
    </p>
  );
}

export function Skeleton({ lines = 3 }: { lines?: number }) {
  return (
    <div className="space-y-2" aria-hidden>
      {Array.from({ length: lines }).map((_, index) => (
        <div key={index} className="pulso h-14 rounded-xl bg-surface-2" />
      ))}
    </div>
  );
}

export function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: ReactNode;
}) {
  return (
    <label className="block space-y-1.5">
      <span className="text-sm font-medium">{label}</span>
      {children}
      {hint && <span className="block text-xs text-muted">{hint}</span>}
    </label>
  );
}

export const inputClass =
  "w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm placeholder:text-muted/70 focus:border-accent focus:outline-none";

/** El dinero siempre con el mismo formato: cuatro decimales, porque son centavos. */
export const money = new Intl.NumberFormat("es-MX", {
  style: "currency",
  currency: "USD",
  minimumFractionDigits: 4,
  maximumFractionDigits: 4,
});

export const number = new Intl.NumberFormat("es-MX");

export function relativeTime(at: number): string {
  const seconds = Math.round((Date.now() - at) / 1000);
  if (seconds < 60) return "hace un momento";
  if (seconds < 3600) return `hace ${Math.floor(seconds / 60)} min`;
  if (seconds < 86_400) return `hace ${Math.floor(seconds / 3600)} h`;
  return new Date(at).toLocaleDateString("es-MX", {
    day: "numeric",
    month: "short",
  });
}
