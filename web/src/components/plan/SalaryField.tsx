"use client";

import { useId, useState } from "react";
import { AppSelect } from "@/components/ui/app-select";
import type { PlanSalaryFloor } from "@/lib/plan/types";
import { FieldLabel, planInput } from "./fields";

/** Every currency the browser knows, by code. */
function currencyOptions(current: string) {
  const codes = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("currency") : ["AUD", "CAD", "EUR", "GBP", "INR", "SGD", "USD"];
  const names = new Intl.DisplayNames(["en"], { type: "currency" });
  return [...new Set([current, ...codes])].map((code) => ({ value: code, label: code, description: names.of(code) }));
}

export function SalaryField({ value, fallbackCurrency, onChange }: { value: PlanSalaryFloor | null; fallbackCurrency: string; onChange: (value: PlanSalaryFloor | null) => void }) {
  const id = useId();
  // Kept here too, so the currency stays chosen while the amount is empty.
  const [amount, setAmount] = useState(value ? String(value.amount) : "");
  const [currency, setCurrency] = useState(value?.currency ?? fallbackCurrency);
  const [period, setPeriod] = useState<PlanSalaryFloor["period"]>(value?.period ?? "month");
  const [options] = useState(() => currencyOptions(currency));

  const save = (next: { amount?: string; currency?: string; period?: PlanSalaryFloor["period"] }) => {
    const n = Number(next.amount ?? amount);
    onChange(n > 0 ? { amount: n, currency: next.currency ?? currency, period: next.period ?? period } : null);
  };

  return (
    <div className="space-y-2">
      <FieldLabel htmlFor={id} hint="A job that says it pays less counts as breaking a limit. Leave empty for no lowest pay.">
        Lowest pay you&apos;d accept
      </FieldLabel>
      <div className="flex flex-wrap gap-2">
        <AppSelect
          value={currency}
          onValueChange={(v) => {
            setCurrency(v);
            save({ currency: v });
          }}
          options={options}
          aria-label="Currency"
          className="w-24"
        />
        <input
          id={id}
          type="text"
          inputMode="numeric"
          autoComplete="off"
          value={amount}
          onChange={(e) => {
            const digits = e.target.value.replace(/\D/g, "").slice(0, 10);
            setAmount(digits);
            save({ amount: digits });
          }}
          placeholder="No limit"
          className={`${planInput} h-10 w-36`}
        />
        <AppSelect
          value={period}
          onValueChange={(v) => {
            const next = v === "year" ? "year" : "month";
            setPeriod(next);
            save({ period: next });
          }}
          options={[
            { value: "month", label: "a month" },
            { value: "year", label: "a year" },
          ]}
          aria-label="Pay period"
          className="w-28"
        />
      </div>
    </div>
  );
}
