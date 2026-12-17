import type { ScreeningVault } from "@/types";

export type FactKey = Exclude<keyof ScreeningVault, "custom_snippets">;

/** The fixed facts every form asks for. Always sent to the AI with each question. */
export const FACT_FIELDS: { key: FactKey; label: string; placeholder: string }[] = [
  { key: "work_authorization", label: "Work rights", placeholder: "e.g. Citizen / PR / need a visa" },
  { key: "sponsorship_required", label: "Sponsorship", placeholder: "e.g. No" },
  { key: "notice_period", label: "Notice", placeholder: "e.g. 1 month" },
  { key: "salary_expectation", label: "Salary", placeholder: "e.g. 8,000 SGD a month" },
  { key: "relocation_preference", label: "Relocation", placeholder: "e.g. Remote or Singapore only" },
  { key: "years_of_experience", label: "Experience", placeholder: "e.g. 6 years" },
];

export function filledFacts(vault: ScreeningVault) {
  return FACT_FIELDS.map((f) => ({ ...f, value: (vault[f.key] || "").trim() })).filter((f) => f.value);
}
