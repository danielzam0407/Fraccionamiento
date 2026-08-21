"use client";

import { money } from "@/components/ui";

/**
 * El presupuesto, a la vista.
 *
 * Un agente cuyo costo solo aparece en la factura a fin de mes es un agente que
 * nadie está midiendo. Esta barra es la razón por la que alguien se anima a
 * dejarlo trabajar solo.
 */
export type Budget = {
  month: string;
  spentUsd: number;
  limitUsd: number;
  remainingUsd: number;
  used: number;
  exhausted: boolean;
  warning: boolean;
};

export function BudgetBar({ budget }: { budget: Budget }) {
  const porcentaje = Math.min(100, Math.round(budget.used * 100));
  const color = budget.exhausted
    ? "bg-danger"
    : budget.warning
      ? "bg-warn"
      : "bg-accent";

  return (
    <div className="rounded-xl border border-line bg-surface p-5">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="text-sm font-medium">Presupuesto de {budget.month}</p>
        <p className="text-sm tabular-nums text-muted">
          {money.format(budget.spentUsd)} de {money.format(budget.limitUsd)}
        </p>
      </div>

      <div
        className="mt-3 h-2 overflow-hidden rounded-full bg-surface-2"
        role="progressbar"
        aria-valuenow={porcentaje}
        aria-valuemin={0}
        aria-valuemax={100}
        aria-label={`Presupuesto usado: ${porcentaje} por ciento`}
      >
        <div
          className={`h-full rounded-full transition-all ${color}`}
          style={{ width: `${porcentaje}%` }}
        />
      </div>

      <p className="mt-2 text-xs text-muted">
        {budget.exhausted
          ? "Se acabó: el agente y el clasificador están detenidos hasta el corte o hasta que subas el tope en Ajustes."
          : budget.warning
            ? `Llevas ${porcentaje}%. Quedan ${money.format(budget.remainingUsd)}.`
            : `Quedan ${money.format(budget.remainingUsd)} este mes.`}
      </p>
    </div>
  );
}
