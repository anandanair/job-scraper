"use client";

import { useEffect, useId, useState } from "react";
import { Plus } from "lucide-react";
import { LocationCombobox } from "@/components/setup/LocationCombobox";
import { SettingsCard } from "@/components/settings/SettingsPrimitives";
import { AppSelect } from "@/components/ui/app-select";
import { JOB_TYPE_LABELS, SENIORITY_LABELS, SOURCE_NAMES, WORK_MODE_LABELS } from "@/lib/plan/labels";
import { planSources } from "@/lib/plan/prepare";
import { SEARCHES_PER_RUN } from "@/lib/plan/rotation";
import { planTerms } from "@/lib/plan/to-profile";
import {
  isSingaporePlan,
  JOB_TYPES,
  PLAN_LIMITS,
  PLAN_SENIORITIES,
  WORK_MODES,
  type PlanDirection,
  type PlanSalaryFloor,
  type SearchPlan,
} from "@/lib/plan/types";
import { PRESET_GEO_LOCATIONS, resolveGeoLocation, type GeoLocationItem } from "@/lib/setup/geoLocations";
import { DirectionCard } from "./DirectionCard";
import { ChoiceChips, FieldLabel, ListField, planInput, ToggleRow } from "./fields";

function SectionTitle({ title, text }: { title: string; text: string }) {
  return (
    <div>
      <h2 className="text-base font-bold tracking-tight text-foreground">{title}</h2>
      <p className="mt-0.5 text-sm text-muted-foreground">{text}</p>
    </div>
  );
}

/** Every currency the browser knows, by code. */
function currencyOptions(current: string) {
  const codes = typeof Intl.supportedValuesOf === "function" ? Intl.supportedValuesOf("currency") : ["AUD", "CAD", "EUR", "GBP", "INR", "SGD", "USD"];
  const names = new Intl.DisplayNames(["en"], { type: "currency" });
  return [...new Set([current, ...codes])].map((code) => ({ value: code, label: code, description: names.of(code) }));
}

function SalaryField({ value, fallbackCurrency, onChange }: { value: PlanSalaryFloor | null; fallbackCurrency: string; onChange: (value: PlanSalaryFloor | null) => void }) {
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

/**
 * The whole plan as a form. Give it a new `key` when the plan is replaced from outside (a new
 * draft, an undo), so half-typed fields start over.
 */
export function PlanEditor({ plan, onChange }: { plan: SearchPlan; onChange: (plan: SearchPlan) => void }) {
  const [places, setPlaces] = useState<GeoLocationItem[]>(PRESET_GEO_LOCATIONS);
  const notesId = useId();
  const authorizationId = useId();
  const update = (changes: Partial<SearchPlan>) => onChange({ ...plan, ...changes });
  const location = plan.locations[0];
  const words = planTerms(plan).length;

  useEffect(() => {
    let alive = true;
    fetch("/api/setup/locations")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (alive && Array.isArray(data?.locations) && data.locations.length > 0) setPlaces(data.locations);
      })
      .catch(() => {});
    return () => {
      alive = false;
    };
  }, []);

  const setDirection = (id: string, next: PlanDirection) =>
    update({ directions: plan.directions.map((d) => (d.id === id ? next : d)) });

  const addDirection = () =>
    update({
      directions: [
        ...plan.directions,
        { id: `own-${Date.now().toString(36)}`, name: "", priority: "main", enabled: true, reason: "", terms: [], remoteTags: [] },
      ],
    });

  const setPlace = (name: string, geoId: string) => {
    const place = resolveGeoLocation(name, geoId);
    const next = { ...plan, locations: [{ name: place.name, geoId: place.geoId, workModes: location?.workModes ?? [] }] };
    onChange({ ...next, sources: planSources(next) }); // MyCareersFuture only lists jobs in Singapore
  };

  const setCompanies = (items: string[]) => {
    const companies = items.map((c) => c.toLowerCase().trim());
    // The first company is a clear sign they want this site; after that the switch is theirs.
    const first = plan.companies.length === 0 && companies.length > 0;
    update({ companies, ...(first ? { sources: plan.sources.map((s) => (s.id === "ats" ? { ...s, enabled: true } : s)) } : {}) });
  };

  return (
    <div className="space-y-5">
      <section className="space-y-3">
        <SectionTitle
          title="What to look for"
          text={
            words > SEARCHES_PER_RUN
              ? `${words} search words take turns, ${SEARCHES_PER_RUN} on each site per run. Main goals get most of them.`
              : "Each kind of work has its own search words. Main goals are searched the most."
          }
        />
        {plan.directions.length > 0 && (
          <ul className="space-y-3">
            {plan.directions.map((d) => (
              <DirectionCard
                key={d.id}
                direction={d}
                onChange={(next) => setDirection(d.id, next)}
                onRemove={() => update({ directions: plan.directions.filter((x) => x.id !== d.id) })}
              />
            ))}
          </ul>
        )}
        {plan.directions.length < PLAN_LIMITS.directions && (
          <button
            type="button"
            onClick={addDirection}
            className="inline-flex h-11 w-full items-center justify-center gap-1.5 rounded-2xl border border-dashed border-border-strong text-sm font-semibold text-foreground-secondary hover:bg-muted/60 cursor-pointer"
          >
            <Plus className="size-4" aria-hidden /> Add another kind of work
          </button>
        )}
      </section>

      <section className="space-y-3">
        <SectionTitle title="Where and how" text="Leave a group empty if you're open to anything." />
        <SettingsCard className="grid gap-6 md:grid-cols-2">
          <div className="space-y-2">
            <FieldLabel>Place</FieldLabel>
            <LocationCombobox locations={places} selectedLocation={location?.name ?? ""} onSelect={(l) => setPlace(l.name, l.geoId)} />
          </div>
          {location && (
            <ChoiceChips
              label="Ways of working"
              options={WORK_MODES}
              labels={WORK_MODE_LABELS}
              value={location.workModes}
              onChange={(workModes) => update({ locations: [{ ...location, workModes }] })}
            />
          )}
          <ChoiceChips label="Job types" options={JOB_TYPES} labels={JOB_TYPE_LABELS} value={plan.jobTypes} onChange={(jobTypes) => update({ jobTypes })} />
          <ChoiceChips label="Level" options={PLAN_SENIORITIES} labels={SENIORITY_LABELS} value={plan.seniority} onChange={(seniority) => update({ seniority })} />
        </SettingsCard>
      </section>

      <section className="space-y-3">
        <SectionTitle title="Limits" text="A job that clearly breaks one never counts as a good match. You still see it, with the line that breaks it." />
        <SettingsCard className="grid gap-6 md:grid-cols-2">
          <SalaryField
            value={plan.salaryFloor}
            fallbackCurrency={isSingaporePlan(plan) ? "SGD" : "USD"}
            onChange={(salaryFloor) => update({ salaryFloor })}
          />
          <ListField
            label="Deal-breakers"
            hint="Things you won't accept in a job."
            items={plan.dealbreakers}
            onChange={(dealbreakers) => update({ dealbreakers })}
            placeholder="e.g. No night shifts"
            maxLength={200}
            tone="danger"
          />
          <ListField
            label="Languages you can work in"
            items={plan.languages}
            onChange={(languages) => update({ languages })}
            placeholder="e.g. English"
          />
          <div className="space-y-2">
            <FieldLabel htmlFor={authorizationId}>Permission to work</FieldLabel>
            <input
              id={authorizationId}
              type="text"
              value={plan.workAuthorization}
              maxLength={300}
              onChange={(e) => update({ workAuthorization: e.target.value })}
              placeholder="e.g. Need a visa sponsor"
              className={`${planInput} h-11 md:h-10`}
            />
          </div>
          <ListField
            label="Skills or tools to avoid"
            hint="Jobs with one of these in the title are skipped."
            items={plan.avoidSkills}
            onChange={(avoidSkills) => update({ avoidSkills })}
            placeholder="e.g. Cold calling"
            tone="danger"
          />
          <ListField
            label="Companies to skip"
            items={plan.blockedCompanies}
            onChange={(blockedCompanies) => update({ blockedCompanies })}
            placeholder="Company name"
            limit={100}
            tone="danger"
          />
        </SettingsCard>
      </section>

      <section className="space-y-3">
        <SectionTitle title="What you'd like" text="These raise a job's score but never rule one out." />
        <SettingsCard className="grid gap-6 md:grid-cols-2">
          <ListField
            label="Skills you enjoy using"
            items={plan.favouriteSkills}
            onChange={(favouriteSkills) => update({ favouriteSkills })}
            placeholder="e.g. Teaching"
          />
          <ListField
            label="What matters in a company"
            items={plan.culture}
            onChange={(culture) => update({ culture })}
            placeholder="e.g. Time to learn"
          />
          <div className="space-y-2 md:col-span-2">
            <FieldLabel htmlFor={notesId} hint="Used when scoring jobs.">
              Anything else
            </FieldLabel>
            <textarea
              id={notesId}
              rows={2}
              value={plan.notes}
              maxLength={PLAN_LIMITS.notes}
              onChange={(e) => update({ notes: e.target.value })}
              className={`${planInput} resize-y py-2.5`}
            />
          </div>
          <div className="space-y-2 md:col-span-2">
            <ToggleRow
              checked={plan.dreamMode}
              onChange={(dreamMode) => update({ dreamMode })}
              label="Dream mode"
              hint="Also looks up each company's reviews and news before scoring. Takes longer and uses a little more AI."
            />
            {!plan.dreamMode && plan.culture.length > 0 && (
              <p className="text-xs text-muted-foreground">
                Dream mode would help here: job posts rarely say what a company is really like.
              </p>
            )}
          </div>
        </SettingsCard>
      </section>

      <section className="space-y-3">
        <SectionTitle title="Job sites" text="Where to search." />
        <SettingsCard className="space-y-5">
          <div className="grid gap-2 md:grid-cols-2">
            {plan.sources.map((s) => (
              <ToggleRow
                key={s.id}
                checked={s.enabled}
                onChange={(enabled) => {
                  const sources = plan.sources.map((x) => (x.id === s.id ? { ...x, enabled } : x));
                  update({ sources: planSources({ ...plan, sources }) }); // the reason depends on the switch
                }}
                label={SOURCE_NAMES[s.id]}
                hint={s.reason}
              />
            ))}
          </div>
          <ListField
            label="Companies to check directly"
            hint={
              <>
                The company&apos;s name in its Greenhouse, Lever or Ashby job page address, like{" "}
                <span className="font-mono text-foreground-secondary">stripe</span> in jobs.lever.co/stripe.
              </>
            }
            items={plan.companies}
            onChange={setCompanies}
            placeholder="e.g. stripe"
            limit={100}
          />
        </SettingsCard>
      </section>
    </div>
  );
}
